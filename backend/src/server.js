// import dotenv from 'dotenv';
dotenv.config();

const { validateRequiredEnv } = await import('./config/env.js');
validateRequiredEnv();

const { default: app } = await import('./app.js');
const { default: connectDB } = await import('./config/db.js');
const { seedDefaultConfigsIfEmpty } = await import('../scripts/seed-configs.mjs');

await connectDB();
await seedDefaultConfigsIfEmpty();

const PORT = Number(process.env.PORT) || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] FarmWise backend listening on 0.0.0.0:${PORT} (${process.env.NODE_ENV || 'development'})`);
});
