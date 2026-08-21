import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import type { ErrorRequestHandler } from 'express';
import { authRouter } from './routes/auth';
import { locationsRouter } from './routes/locations';
import { unitsRouter } from './routes/units';
import { learnRouter } from './routes/learn';
import { quizRouter } from './routes/quiz';
import { listenRouter } from './routes/listen';
import { speakRouter } from './routes/speak';
import { profileRouter } from './routes/profile';
import { leaderboardRouter } from './routes/leaderboard';
import { badgesRouter } from './routes/badges';
import { adminRouter } from './routes/admin';
import { questsRouter } from './routes/quests';
import { teacherRouter } from './routes/teacher';
import { schoolRouter } from './routes/school';
import { aiRouter } from './routes/ai';
import { classesRouter } from './routes/classes';
import { setupBattleWebSocket } from './ws/battle';
import { AppError } from './lib/errors';

// Defaults to the Vite dev server; set CORS_ORIGIN (comma-separated for multiple)
// in production to the real frontend domain instead of leaving this wide open.
const corsOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((o) => o.trim());

const app = express();
// Behind nginx in production — trust the first hop's X-Forwarded-For so
// req.ip is the real client IP (needed for IP-keyed rate limiting), not
// nginx's own address.
app.set('trust proxy', 1);
app.use(cors({ origin: corsOrigins }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/units', unitsRouter);
app.use('/api/learn', learnRouter);
app.use('/api/quiz', quizRouter);
app.use('/api/listen', listenRouter);
app.use('/api/speak', speakRouter);
app.use('/api', profileRouter);
app.use('/api/leaderboard', leaderboardRouter);
app.use('/api/badges', badgesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/quests', questsRouter);
app.use('/api/teacher', teacherRouter);
app.use('/api/school', schoolRouter);
app.use('/api/ai', aiRouter);
app.use('/api/classes', classesRouter);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Serverda xatolik yuz berdi' } });
};
app.use(errorHandler);

const port = Number(process.env.PORT) || 4000;
const server = http.createServer(app);
setupBattleWebSocket(server);

server.listen(port, () => {
  console.log(`Bilimdan API listening on http://localhost:${port}`);
});
