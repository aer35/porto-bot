import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NewTx } from '../components/ledger.js';

// config.ts validates env at import, so set it before loading anything that opens the database.
Object.assign(process.env, { DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: 'c', DISCORD_GUILD_ID: 'g', DB_PATH: ':memory:' });
const ticker = await import('../commands/ticker.js');
const { commitChange } = await import('../components/userLedger.js');

const trade = (fields: Partial<NewTx>): NewTx => ({
  user_id: 'a', sec_type: 'STOCK', side: 'BUY', ticker: 'AMD', shares: 10_000, price: 100, trade_date: 86_400,
  split_from: null, split_to: null, opt_right: null, strike: null, expiry: null, ...fields,
});
const buy = (user_id: string, fields: Partial<NewTx>) => commitChange(user_id, { insert: trade({ user_id, ...fields }) });

// The member typing, 'viewer', holds only AMD. Others hold AMD and AMZN shares and a coin; AMAT is
// held only as options, and AMGN was fully sold, so neither has an investor for /ticker to list.
buy('viewer', {});
buy('a', {});
buy('a', { ticker: 'AMZN' });
buy('b', { sec_type: 'CRYPTO', ticker: 'BTC-USD' });
// 2099-01-16, far enough ahead that the contract is never expired when the tests run.
buy('b', { ticker: 'AMAT', sec_type: 'OPTION', shares: 1, opt_right: 'CALL', strike: 150, expiry: Date.parse('2099-01-16T12:00:00Z') / 1000 });
buy('b', { ticker: 'AMGN' });
buy('b', { ticker: 'AMGN', side: 'SELL', trade_date: 172_800 });
// 26 tickers starting with ZZ, one more than Discord allows.
for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') buy('b', { ticker: `ZZ${letter}` });

let nextId = 0;
// Types `typed` into /ticker as `user`. `waits` records each debounce asked for, `finishWait` ends
// it, and `responses` holds every answer sent to Discord.
function type(typed: string, user = 'viewer') {
  const responses: string[][] = [];
  const waits: number[] = [];
  let finishWait = () => {};
  const done = ticker.autocomplete(
    {
      id: String(nextId++),
      user: { id: user },
      options: { getFocused: () => typed },
      respond: async (choices: { value: string }[]) => void responses.push(choices.map((c) => c.value)),
    } as never,
    (ms: number) => {
      waits.push(ms);
      return new Promise<void>((resolve) => (finishWait = resolve));
    },
  );
  return { responses, waits, finish: () => (finishWait(), done) };
}
// What `typed` suggests once the debounce ends.
async function suggested(typed: string) {
  const { responses, finish } = type(typed);
  await finish();
  assert.equal(responses.length, 1);
  return responses[0];
}

test("/ticker's ticker option has autocomplete turned on", () => {
  const { options } = ticker.data.toJSON() as { options: { autocomplete?: boolean }[] };
  assert.equal(options[0].autocomplete, true);
});

test('/ticker answers fewer than 2 characters with no suggestions, without waiting', async () => {
  for (const typed of ['', 'B', ' a ']) {
    const { responses, waits, finish } = type(typed);
    await finish();
    assert.deepEqual([responses, waits], [[[]], []], JSON.stringify(typed));
  }
});

test('/ticker suggests what any member holds as shares or coins, each ticker once', async () => {
  assert.deepEqual(await suggested('AM'), ['AMD', 'AMZN']);
});

test('/ticker suggests the stored form of a coin typed by its bare symbol', async () => {
  assert.deepEqual(await suggested('btc'), ['BTC-USD']);
  assert.deepEqual(await suggested(' bt'), ['BTC-USD'], 'spaces around it are ignored, as they are on submit');
});

test('/ticker suggests at most the 25 choices Discord allows', async () => {
  assert.equal((await suggested('ZZ')).length, 25);
});

test("/ticker waits a second and answers only a member's newest keystroke", async () => {
  const first = type('AM');
  const second = type('AMZ');
  await first.finish();
  assert.deepEqual(second.responses, [], 'still waiting');
  await second.finish();
  assert.deepEqual([first.responses, second.responses], [[], [['AMZN']]]);
  assert.deepEqual([first.waits, second.waits], [[1_000], [1_000]]);
});

test("/ticker answers two members typing at once, neither cancelling the other's", async () => {
  const viewer = type('AMD');
  const other = type('BTC', 'a');
  await viewer.finish();
  await other.finish();
  assert.deepEqual([viewer.responses, other.responses], [[['AMD']], [['BTC-USD']]]);
});
