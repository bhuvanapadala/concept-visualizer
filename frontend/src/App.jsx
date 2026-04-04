import React, { useState } from 'react';
import Visualizer from './Visualizer';
import './App.css';

function App() {
  const [input, setInput] = useState('');
  const [textArea, setTextArea] = useState('');
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [visualization, setVisualization] = useState(null);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    if (!input.trim() && !textArea.trim() && !file) {
      setError('Please provide input (topic, description, or file)');
      return;
    }

    setLoading(true);
    setError('');
    setVisualization(null); // ✅ clear old output

    const formData = new FormData();

    
    const combinedText = `${input} ${textArea}`.trim();
    if (combinedText) formData.append('text', combinedText);

    if (file) formData.append('file', file);

    try {
      const response = await fetch('https://ai-concept-backend.onrender.com/api', {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      // ✅ DEBUG LOG (VERY IMPORTANT)
      console.log("API RESPONSE:", data);

      if (response.ok) {
        // ✅ Validate structure before using
        if (!data.nodes || !data.edges) {
          throw new Error("Invalid visualization format");
        }

        setVisualization(data);
      } else {
        setError(data.error || 'Failed to generate visualization');
        if (data.fallback) setVisualization(data.fallback);
      }

    } catch (err) {
      console.error("ERROR:", err);
      setError('Something went wrong. Check console.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];

    if (
      selectedFile &&
      (selectedFile.type === 'application/pdf' ||
        selectedFile.type === 'text/plain')
    ) {
      setFile(selectedFile);
      setError('');
    } else {
      setError('Please upload a PDF or text file');
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>AI Concept Visualizer</h1>
        <p>Transform any concept into clear visualizations</p>
      </header>

      <div className="input-section">
        <div className="input-group">
          <input
            type="text"
            placeholder="Enter a topic..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="input-field"
          />
        </div>

        <div className="input-group">
          <textarea
            placeholder="Or paste description..."
            value={textArea}
            onChange={(e) => setTextArea(e.target.value)}
            rows="4"
            className="textarea-field"
          />
        </div>

        <div className="input-group">
          <input
            type="file"
            onChange={handleFileChange}
            accept=".pdf,.txt"
            className="file-input"
          />
          {file && <span className="file-name">📄 {file.name}</span>}
        </div>

        <button
          onClick={handleGenerate}
          disabled={loading}
          className="generate-btn"
        >
          {loading ? 'Generating...' : '✨ Generate Visualization'}
        </button>

        {error && <div className="error-message">{error}</div>}
      </div>

      <div className="visualization-section">
        {visualization ? (
          <div style={{ width: "100%", height: "100%", overflow: "auto" }}>
  <Visualizer data={visualization} />
</div>
        ) : (
          <div className="placeholder">
            <div className="placeholder-icon">🎨</div>
            <h3>Your visualization will appear here</h3>
            <p>Enter a topic or description</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;