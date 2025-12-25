import express from 'express';
import cors from 'cors';

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Root route to guide users
app.get('/', (req, res) => {
  res.send(`
    <div style="font-family: sans-serif; padding: 2rem; text-align: center; background: #000; color: #fff; height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center;">
      <h1 style="margin-bottom: 0.5rem;">Video Toolbox Backend</h1>
      <p style="color: #71717a;">The API server is running on port ${PORT}.</p>
      <a href="http://localhost:5173" style="margin-top: 2rem; color: #fff; text-decoration: none; border: 1px solid #3f3f46; padding: 0.75rem 1.5rem; border-radius: 0.25rem;">Open Frontend App (Port 5173)</a>
    </div>
  `);
});

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

