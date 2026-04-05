import express from 'express';
import cors from 'cors';
import multer from 'multer';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from "@google/generative-ai";
import pdfParse from 'pdf-parse';
import { fileURLToPath } from 'url';

dotenv.config();

// Fix __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configure multer for file upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir);
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }
});

// PDF parser
console.log('PDF parser loaded successfully');

// PDF extraction
async function extractPDFText(filePath) {
  try {
    console.log("Reading PDF from:", filePath);
    
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(dataBuffer);
    
    let extractedText = data.text;
    extractedText = extractedText
      .replace(/\s+/g, ' ')
      .replace(/\n/g, ' ')
      .replace(/[^\x00-\x7F]/g, '')
      .trim();
    
    console.log(`PDF extracted: ${extractedText.length} characters`);
    return extractedText;
  } catch (err) {
    console.error("PDF extraction error:", err.message);
    throw new Error(`Failed to extract PDF text: ${err.message}`);
  }
}

// Validate and fix visualization
function validateAndFixVisualization(viz) {
  if (!viz || !viz.nodes || !Array.isArray(viz.nodes) || viz.nodes.length < 3) {
    console.log("Invalid visualization, needs more nodes");
    return null;
  }
  
  const uniqueNodes = [];
  const seenLabels = new Set();
  
  for (const node of viz.nodes) {
    const cleanLabel = node.label.toLowerCase().trim();
    if (!seenLabels.has(cleanLabel) && node.label.length > 2) {
      seenLabels.add(cleanLabel);
      uniqueNodes.push(node);
    }
  }
  viz.nodes = uniqueNodes;
  
  if (viz.edges && Array.isArray(viz.edges)) {
    const uniqueEdges = [];
    const edgeKeys = new Set();
    for (const edge of viz.edges) {
      const key = `${edge.source}|${edge.target}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        uniqueEdges.push(edge);
      }
    }
    viz.edges = uniqueEdges;
  }
  
  if (!viz.type) {
    viz.type = 'mindmap';
  }
  
  return viz;
}

// Improved prompt for better JSON generation
function buildPrompt(userInput) {
    const forcedType = detectVisualizationType(userInput);
  return `
You are an expert educator + visual architect.

Your job is to convert the given content into a HIGH-QUALITY structured visualization.

FORCE VISUALIZATION TYPE: ${forcedType}

IMPORTANT:
You MUST strictly use this type: ${forcedType}
Do NOT choose any other type.

INPUT:
${userInput}

------------------------------------
🔥 CORE GOAL:
- The visualization must HELP A STUDENT LEARN deeply
- Nodes must contain REAL INFORMATION (not keywords)
- Each node should explain something useful

------------------------------------
🎯 AUTO TYPE SELECTION:
Choose BEST type based on input:

- Contains concepts, topics, categories, definitions → mindmap
- Contains steps, sequence, process flow, decisions  → flowchart
- Contains phases, stages, timeline, progression , Learning path , courses , subjects → roadmap
- Contains numbers, percentages, comparisons → barchart/linechart/piechart
Contains mixed or corrupted data → flowchart (cleaning pipeline)

------------------------------------
📌 NODE RULES:
- NO vague labels (❌ "Overview", ❌ "Concept", ❌ "Thing")
- Each node must contain MEANINGFUL NODES and no disconnected or orphan nodes
- Labels should be slightly descriptive (2-3 words allowed)
- Cover ALL important aspects of input
- Add sub-levels where needed (depth is important)

------------------------------------
📌 STRUCTURE RULES:

👉 MINDMAP:
- ONE central root
- Branch into multiple main ideas
- Each branch must have sub-details not more than 3 or 4 words
- Tree structure (NO cross links) and can be any deeper and any number of sub nodes

👉 FLOWCHART:
- MUST start with "Start"
- MUST end with "End"
- Include processes + decisions
- Every decision must have 2 paths (Yes/No)
- NO broken paths
- NO overlapping of nodes

👉 ROADMAP:

- Root node (Level 0):
  → Single central goal node

- Phase nodes (Level 1):
  → required number of phases
  → Spread horizontally (like columns)

- Task nodes (Level 2):
  → Each phase can have any number of tasks based on input
  → Tasks should be SHORT (2–4 words)
  → Placed under their phase

- Milestone nodes (Level 3):
  → One per phase
  → Acts as connector to next phase


👉 CHARTS:
- NO edges
- Nodes must have numeric values

------------------------------------
📌 EDGE RULES:
- Every node must be connected
- NO disconnected nodes or orphan nodes in any visualization
- NO random linking
- Logical parent-child relationships only

IMPORTANT:
- Let the ACTUAL input content decide the visualization type
- You should strictly give proper visualization 

------------------------------------
📌 OUTPUT FORMAT (STRICT JSON ONLY):

{
  "type": "mindmap | flowchart | roadmap | barchart | linechart | piechart",
  "nodes": [
    { "id": "n1", "label": "Detailed meaningful text", "level": 0 }
  ],
  "edges": [
    { "id": "e1", "source": "n1", "target": "n2", "label": "optional" }
  ]
}

------------------------------------
✅ FINAL CHECK (MANDATORY BEFORE OUTPUT):
- No vague nodes
- No missing connections
- Give visualization which is most suitable to given input
- No broken flow
- Information is sufficient for learning
- Don't give pdf or paragraph data as linear structures

------------------------------------

Generate ONLY JSON. No explanation.
`;
}

// Generate visualization using OpenRouter
async function generateVisualization(text) {
  const MODELS = [
        "gemini-2.5-flash-lite",
        "gemini-2.5-flash",
        "gemini-2.5-pro",
        "gemini-1.5-flash",
        "gemini-1.5-pro",
        "gemini-3.1-pro",
        "gemini-3.1-flash-lite",
        "gemini-3-flash",
        "gemini-3-flash-live",
        "gemini-2-flash",
        "gemini-2-flash-lite",
        "gemini-2-flash-lite",
        "google/gemma-3-1b",
        "google/gemma-3-4b",
        "google/gemma-3-2b",
        "google/gemma-4-26b",
        "google/gemma-4-31b"
        
    ];
    const prompt = buildPrompt(text);
    for (const modelName of MODELS) {
  try {
    console.log(`Trying model: ${modelName}`);

    if (modelName.startsWith("gemini")) {
      const model = genAI.getGenerativeModel({ model: modelName });

      const result = await model.generateContent(prompt);
      const response = await result.response;
      let content = response.text();

      content = content.trim();

      if (content.startsWith("```")) {
        content = content.replace(/```json/g, "").replace(/```/g, "").trim();
      }

      return JSON.parse(content);
    }

    else if (modelName.startsWith("google/gemma")) {
      // call HuggingFace (or skip for now)
      continue;
    }

  } catch (e) {
    console.log(`❌ Model failed: ${modelName} → ${e.message}`);
    continue;
  }
}

  return {
    error: "All Gemini models failed"
  };

}

// API Endpoint (unchanged)
app.post('/api/generate', upload.single('file'), async (req, res) => {
  let inputText = '';
  
  try {
    if (req.body.text && req.body.text.trim()) {
      inputText = req.body.text.trim();
    }
    else if (req.file) {
      if (req.file.mimetype === 'application/pdf') {
        inputText = await extractPDFText(req.file.path);
      } else {
        inputText = fs.readFileSync(req.file.path, 'utf8');
        inputText = inputText.substring(0, 4000);
      }
    } 
    else {
      return res.status(400).json({ error: 'No input provided' });
    }
    
    const visualization = await generateVisualization(inputText);
    
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    
    res.json(visualization);
    
  } catch (error) {
    console.error('API error:', error);
    res.status(500).json({ error: error.message });
  }
});

function detectVisualizationType(input) {
  const text = input.toLowerCase();

  // 🎯 ROADMAP (course / learning)
  if (
    text.includes("roadmap") ||
    text.includes("learn") ||
    text.includes("course") ||
    text.includes("syllabus") ||
    text.includes("become") ||
    text.includes("progression") ||
    text.includes("role") ||
    text.includes("phases") ||
    text.includes("stages") ||
    text.includes("Learning path")
  ) {
    return "roadmap";
  }

  // 🔄 FLOWCHART (process / steps)
  if (
    text.includes("process") ||
    text.includes("steps") ||
    text.includes("how") ||
    text.includes("working") ||
    text.includes("flow") ||
    text.includes("algorithm")||
    text.includes("workflow") ||
    text.includes("decisions")
  ) {
    return "flowchart";
  }

  // 📊 CHART (data/numbers)
  if (
    text.includes("statistics") ||
    text.includes("data") ||
    text.includes("growth") ||
    text.includes("analysis")
  ) {
    return "barchart";
  }

  // 🧠 DEFAULT
  return "mindmap";
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    hasApiKey: !!process.env.GEMINI_API_KEY,
    pdfParser: true
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`🔑 Gemini Key: ${process.env.GEMINI_API_KEY ? '✓ Configured' : '✗ Missing'}`);
});