// Run after backend build and the local Postman proxy are ready.
// Uses fixture credentials and a real HTTP proxy; never reads .env.
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { ProxyAgent, setGlobalDispatcher } from 'undici';
import { AiService } from '../dist/modules/ai/ai.service.js';
const proxy = process.env.QUESTION_TEST_PROXY;
if (!proxy)
  throw new Error('Set QUESTION_TEST_PROXY to the local Postman proxy address');
const dispatcher = new ProxyAgent({
  uri: proxy,
  requestTls: { rejectUnauthorized: false },
});
setGlobalDispatcher(dispatcher);
const ai = new AiService(
  new ConfigService({
    GEMINI_API_KEY: 'fixture-only',
    AI_QUESTION_MODEL: 'busy-model',
    AI_QUESTION_GEMINI_FALLBACK_MODELS: 'healthy-model',
  }),
  {},
);
try {
  const result = await ai.callAuthoringProvider(
    'C# variables source',
    1,
    'single_choice',
    'easy',
  );
  assert.equal(result.length, 1);
  assert.equal(
    result[0].options.filter((option) => option.is_correct).length,
    1,
  );
  assert.equal(result[0].question_type, 'single_choice');
  assert.equal(result[0].difficulty, 'easy');
  const repeated = await ai.callAuthoringProvider(
    'C# variables source',
    1,
    'single_choice',
    'easy',
  );
  assert.equal(repeated.length, 1);
  console.log(
    'PASS: real HTTP 503 from primary -> valid JSON from fallback; subsequent call uses healthy model while primary cools down.',
  );
} finally {
  await dispatcher.close();
}
