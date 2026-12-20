import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const base = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const model = process.env.OLLAMA_MODEL || 'qwen2.5:3b';
try {
  const endpoint = new URL(base);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/' ||
      (!loopback && !['true', '1'].includes(process.env.OLLAMA_ALLOW_REMOTE)) || /cloud/i.test(model) || !/^[a-zA-Z0-9._:/-]{1,160}$/.test(model))
    throw new Error('Invalid local Ollama endpoint or model. Cloud model tags are not allowed.');
  const response = await fetch(new URL('/api/tags', base), { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Ollama API unavailable');
  const data = await response.json();
  if (!data.models?.some(item => item.name === model || item.model === model)) {
    throw new Error(`Model ${model} is not installed. Run: ollama pull ${model}`);
  }
  console.log('Loading local model into memory; the first start can take 1-2 minutes...');
  const warmup = await fetch(new URL('/api/generate', base), {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(180000),
    body: JSON.stringify({ model, prompt: '', stream: false, keep_alive: '10m', options: { num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192 } }),
  });
  if (!warmup.ok) throw new Error('Could not load the local model. Check available RAM/VRAM.');
  const ready = await warmup.json();
  if (!ready.done) throw new Error('Local model did not finish loading.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Ollama unavailable');
  console.error('Start Ollama first, then retry npm run dev:local. No cloud fallback was started.');
  process.exit(1);
}
console.log(`Local AI: ${model}. Cloud fallback: OFF. Existing .env files are unchanged.`);
const env = { ...process.env, OLLAMA_ENABLED: 'true', OLLAMA_MODEL: model, OLLAMA_BASE_URL: base, AI_CLOUD_FALLBACK: 'false' };
const windows = process.platform === 'win32';
const child = spawn(windows ? (process.env.ComSpec || 'cmd.exe') : 'npm', windows ? ['/d', '/s', '/c', 'npm run dev'] : ['run', 'dev'], { cwd: root, env, stdio: 'inherit', windowsHide: true });
child.on('error', () => { console.error('Could not start the web application.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 0; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  if (windows && child.pid) spawn('taskkill', ['/PID', String(child.pid), '/T'], { windowsHide: true, stdio: 'ignore' });
  else child.kill(signal);
});
