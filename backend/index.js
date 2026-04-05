import express from 'express';
import cors from 'cors';
import multer from 'multer';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import pdfParse from 'pdf-parse';
import { fileURLToPath } from 'url';

dotenv.config();

// Fix __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);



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
    
    console.log("Extracted text length:", extractedText.length);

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
You are an expert Visualization Architect and Educator.
Your job is to convert the given content into a CLEAN, STRUCTURED, and HIGH-QUALITY visualization.
INPUT:
${userInput}
------------------------------------
CORE GOAL:
Make visualization EASY TO UNDERSTAND
Focus on CLARITY and LEARNING DEEPLY
Avoid clutter, unnecessary nodes, and confusion
------------------------------------
🎯 AUTO TYPE SELECTION:
Choose ONE best type based on input or meaning (not just keywords):
-concepts/topics/categories/definitions/knowledge structure → mindmap
-steps/sequence/process/workflow/decisions → flowchart
-phases/stages/timeline/progression/Learning path → use roadmap
-numeric/comparative data → use chart(bar/line/pie)
------------------------------------
RULES:
NODEs:
- NO vague labels (❌ "Overview", ❌ "Concept", ❌ "Thing")
- Keep labels short but informative (2–4 words)
- Cover all key ideas and no duplicates
- Add sub-levels where needed
STRUCTURE:
MINDMAP:
- ONE central root
- Branch into multiple main ideas
- Add sub-details to each branch
- STRICTLY Tree structure (NO cross links),can be deeper
FLOWCHART:
- MUST start with "Start"
- MUST end with "End"
- Include processes + decisions
- Every decision must have 2 paths (Yes/No)
- NO broken paths or floating or overlapping paths
ROADMAP:
- Level 0 → Single main goal
- Level 1 → Phases
- Level 2 → Tasks under each phase
- Level 3 → One milestone per phase should act as connector between phases
- Maintain logical progression
CHARTS:
- NO edges
- Nodes must have numeric values
EDGES:
- Every node must be connected.NO disconnected or orphan nodes
- NO random or cross connections
- Every visualization should have 4-6 sublevels and each level can have 5 to 8 nodes and each node can have 3 to 5 child nodes 
- Logical parent-child relationships only
------------------------------------
OUTPUT(STRICT JSON ONLY):
{
  "type": "mindmap | flowchart | roadmap | barchart | linechart | piechart",
  "nodes": [{"id": "n1","label": "meaningful text","level": 0}],
  "edges": [{"id": "e1","source": "n1","target": "n2","label": ""}]
}
------------------------------------
✅ FINAL CHECK (MANDATORY BEFORE OUTPUT):
- No vague or orphan or unnecessary nodes
- No missing connections and No broken flow
- Information is sufficient for learning
RETURN ONLY JSON. No explanation.
`;

// Generate visualization using OpenRouter
async function generateVisualization(text) {
  try {
  console.log(`Generating visualization from: ${text}`);

  const prompt = buildPrompt(text);

  const MODELS = [
    "llama-3.3-70b-versatile",   
    "llama-3.1-8b-instant",
    "qwen/qwen3-32b"     
  ];

  let visualization = null;

  for (const model of MODELS) {
    try {
      console.log("Trying Groq model:", model);

      const response = await axios.post(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          model,
          messages: [
            {
              role: "system",
              content: "Return ONLY valid JSON. No explanation. No markdown."
            },
            {
              role: "user",
              content: prompt
            }
          ],
          temperature: 0.2
        },
        {
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            "Content-Type": "application/json"
          },
          timeout: 30000
        }
      );

      let content = response.data.choices[0].message.content;

      console.log("RAW:", content.substring(0, 150));

      // 🔥 Clean markdown
      content = content.trim();
      if (content.startsWith("```")) {
        content = content.replace(/```json|```/g, "").trim();
      }

      visualization = JSON.parse(content);

      console.log(`✅ Success with ${model}`);
      break;

    } catch (err) {
      console.log(`❌ Failed: ${model}`);
      continue;
    }
  }

  if (!visualization) {
    throw new Error("All Groq models failed");
  }

  // ✅ Validate
  const validViz = validateAndFixVisualization(visualization);

  if (!validViz) {
    throw new Error('Generated visualization has insufficient nodes');
  }

  console.log(`✅ Generated ${validViz.type} with ${validViz.nodes.length} nodes`);

  return validViz;

} catch (error) {
  console.error("AI generation error:", error.message);
  throw error;
}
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
    text.includes("developer") ||
    text.includes("role") ||
    text.includes("engineer")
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
    text.includes("algorithm")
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
    hasApiKey: !!process.env.GROQ_API_KEY,
    pdfParser: true
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});