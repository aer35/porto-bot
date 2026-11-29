import { SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { priceSymbol, withPrices } from '../components/prices.js';
import { UserError } from '../components/userError.js';
import { ANY_TICKER_MAX, parseLookupTicker } from '../components/validate.js';
import { investorsView } from '../components/views.js';
import { investorsOf } from '../queries/holdings.js';
import { exchangeOf } from '../queries/prices.js';
import { messages } from '../strings/messages.js';

export const data = new SlashCommandBuilder()
  .setName('ticker')
  .setDescription(messages.ticker.description)
  .addStringOption((o) =>
    o.setName('ticker').setDescription(messages.options.anyTicker).setRequired(true).setMaxLength(ANY_TICKER_MAX),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const ticker = parseLookupTicker(interaction.options.getString('ticker', true));
  if (!ticker) throw new UserError(messages.invalidLookupTicker);
  const investors = withPrices(investorsOf(ticker));
  // Every holder's row carries the same symbol's price, so the first one's is the ticker's.
  const [first] = investors;
  const quote = first
    ? { price: first.price ?? null, prevClose: first.prevClose ?? null, exchange: exchangeOf(priceSymbol(first)) }
    : { price: null, prevClose: null, exchange: null };
  await interaction.reply(investorsView(ticker, investors, quote));
}
