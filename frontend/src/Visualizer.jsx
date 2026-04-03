import React, { useEffect } from 'react';
import ReactFlow, {
  Controls,
  Background,
  MarkerType,
  useNodesState,
  useEdgesState,
  ReactFlowProvider
} from 'reactflow';
import 'reactflow/dist/style.css';
import dagre from 'dagre';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import './Visualizer.css';

const nodeWidth = 180;
const nodeHeight = 60;

// 🔥 DYNAMIC DAGRE LAYOUT
const getLayout = (nodes, edges, type) => {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));

  // 👉 CHANGE DIRECTION BASED ON TYPE
  if (type === 'roadmap') {
    dagreGraph.setGraph({ rankdir: 'LR' }); // left → right
  } else {
    dagreGraph.setGraph({ rankdir: 'TB' }); // top → bottom
  }

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: nodeWidth, height: nodeHeight });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  return nodes.map((node) => {
    const pos = dagreGraph.node(node.id);
    return {
      ...node,
      position: {
        x: pos.x - nodeWidth / 2,
        y: pos.y - nodeHeight / 2
      }
    };
  });
};

// 🎨 STYLE
const getNodeStyle = (type) => {
  switch (type) {
    case 'mindmap':
      return { background: '#667eea', color: 'white', borderRadius: '20px' };
    case 'flowchart':
      return { background: '#fff', border: '2px solid #ed8936' };
    case 'roadmap':
      return { background: '#764ba2', color: 'white' };
    default:
      return { background: '#f5f5f5', border: '1px solid #ccc' };
  }
};

const VisualizerContent = ({ data }) => {
  const { type, nodes: rawNodes = [], edges: rawEdges = [] } = data;

  // 📊 CHARTS (unchanged logic)
  if (['barchart', 'linechart', 'piechart'].includes(type)) {
    const chartData = rawNodes.map((n) => ({
      name: n.label,
      value: n.value || Math.floor(Math.random() * 100)
    }));

    const COLORS = ['#667eea', '#48bb78', '#ed8936'];

    return (
      <ResponsiveContainer width="100%" height={500}>
        {type === 'barchart' && (
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="value" fill="#667eea" />
          </BarChart>
        )}

        {type === 'linechart' && (
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey="value" stroke="#667eea" />
          </LineChart>
        )}

        {type === 'piechart' && (
          <PieChart>
            <Pie data={chartData} dataKey="value">
              {chartData.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        )}
      </ResponsiveContainer>
    );
  }

  // 🔥 GRAPH TYPES
  const nodes = rawNodes.map((n) => ({
    id: n.id,
    data: { label: n.label },
    position: { x: 0, y: 0 },
    style: getNodeStyle(type)
  }));

  const edges = rawEdges.map((e, i) => ({
    id: e.id || `e-${i}`,
    source: e.from || e.source,
    target: e.to || e.target,
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed }
  }));

  const layoutedNodes = getLayout(nodes, edges, type);

  const [rfNodes, setNodes, onNodesChange] = useNodesState(layoutedNodes);
  const [rfEdges, setEdges, onEdgesChange] = useEdgesState(edges);

  useEffect(() => {
    setNodes(layoutedNodes);
    setEdges(edges);
  }, [data]);

  return (
    <div style={{ width: '100%', height: '100%' }}>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}

        fitView
        panOnDrag
        panOnScroll
        zoomOnScroll
        zoomOnPinch

        minZoom={0.2}
        maxZoom={2}
      >
        <Controls />
        <Background />
      </ReactFlow>
    </div>
  );
};

const Visualizer = ({ data }) => {
  if (!data || !data.nodes?.length) {
    return <div>No data</div>;
  }

  return (
    <ReactFlowProvider>
      <VisualizerContent data={data} />
    </ReactFlowProvider>
  );
};

export default Visualizer;