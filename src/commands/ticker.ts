import { setTimeout as sleep } from 'node:timers/promises';
import { SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction } from 'discord.js';
import { priceSymbol, withPrices } from '../components/prices.js';
import { UserError } from '../components/userError.js';
import { ANY_TICKER_MAX, parseLookupTicker } from '../components/validate.js';
import { investorsView } from '../components/views.js';
import { heldTickers, investorsOf } from '../queries/holdings.js';
import { exchangeOf } from '../queries/prices.js';
import { messages } from '../strings/messages.js';

export const data = new SlashCommandBuilder()
  .setName('ticker')
  .setDescription(messages.ticker.description)
  .addStringOption((o) =>
    o.setName('ticker').setDescription(messages.options.anyTicker).setRequired(true).setMaxLength(ANY_TICKER_MAX).setAutocomplete(true),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const ticker = parseLookupTicker(interaction.options.getString('ticker', true));
  if (!ticker) throw new UserError(messages.invalidLookupTicker);
  const investors = withPrices(investorsOf(ticker));
  const exchange = investors.length ? exchangeOf(priceSymbol(investors[0])) : null;
  await interaction.reply(investorsView(ticker, investors, exchange));
}

// Each member's newest autocomplete interaction still waiting out the debounce: user ID to interaction ID.
const newest = new Map<string, string>();

// Suggests tickers any member holds, since /ticker lists everyone. Discord sends one interaction per
// keystroke, so this waits a second and answers only the member's newest; Discord fails one left
// unanswered for 3 seconds, which leaves 2 for the query and reply. `wait` is a parameter for tests.
export async function autocomplete(interaction: AutocompleteInteraction, wait: (ms: number) => Promise<unknown> = sleep) {
  const typed = interaction.options.getFocused().trim().toUpperCase();
  // Answered, not ignored: Discord shows an unanswered autocomplete as "Loading options failed".
  if (typed.length < 2) return interaction.respond([]);
  const userId = interaction.user.id;
  newest.set(userId, interaction.id);
  await wait(1_000);
  // Replaced by a later keystroke. Discord drops this one, and answering [] would flash an empty list.
  if (newest.get(userId) !== interaction.id) return;
  newest.delete(userId);
  const tickers = heldTickers().filter((t) => t.startsWith(typed));
  // Discord allows at most 25 choices.
  await interaction.respond(tickers.slice(0, 25).map((t) => ({ name: t, value: t })));
}
