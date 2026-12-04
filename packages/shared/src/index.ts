/**
 * The API contract. The web app renders these shapes and the API validates and
 * returns them, so a change here is a change to both sides: typecheck will tell
 * you everywhere that needs updating. They mirror the MVP conceptual model in
 * docs/uml/src/04_domain_mvp.puml.
 *
 * Row ids (`Account.id`, `Holding.id`, ...) are strings. The database assigns
 * them when a case is saved; a row added in the browser carries a temporary
 * local id until then. Saving a case replaces its rows, so ids can change on
 * every save. Nothing should hold on to one across a save.
 *
 * Money is always `Cents`, a whole number. No field here can hold PII.
 * See docs/decisions/0004-money-as-integer-cents.md and 0006-no-pii-anywhere.md.
 */

import type { Cents } from '@ai4rig/engine';

export type { Cents };

export const BUCKETS = ['NOW', 'SOON', 'LATER'] as const;
export type BucketType = (typeof BUCKETS)[number];

export const LIFE_STAGES = [
  'ACCUMULATION_YOUNG_PROFESSIONAL',
  'ACCUMULATION_PEAK_EARNINGS',
  'PRESERVATION',
  'DISTRIBUTION_GO_GO',
  'DISTRIBUTION_SLOW_GO',
  'DISTRIBUTION_NO_GO',
] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

/**
 * US-26. Picks the baseline the life expectancy estimate starts from. Two
 * options because that is what RIG's profile sheet and the period life tables
 * the estimate leans on both use.
 */
export const GENDERS = ['MALE', 'FEMALE'] as const;
export type Gender = (typeof GENDERS)[number];

/**
 * Where a person's life expectancy age came from (US-28): an AI estimate the
 * advisor accepted, or a figure the advisor typed or changed.
 */
export const LIFE_EXPECTANCY_SOURCES = ['AI', 'ADVISOR'] as const;
export type LifeExpectancySource = (typeof LIFE_EXPECTANCY_SOURCES)[number];

export const MONEY_CYCLE_PHASES = ['ACCUMULATION', 'PRESERVATION', 'DISTRIBUTION'] as const;
export type MoneyCyclePhase = (typeof MONEY_CYCLE_PHASES)[number];

/**
 * US-25: the stages of life that belong to each money cycle phase (Blake,
 * Sept 23: pick Distribution and only go-go, slow-go, and no-go show).
 */
export const LIFE_STAGES_BY_PHASE: Readonly<Record<MoneyCyclePhase, readonly LifeStage[]>> = {
  ACCUMULATION: ['ACCUMULATION_YOUNG_PROFESSIONAL', 'ACCUMULATION_PEAK_EARNINGS'],
  PRESERVATION: ['PRESERVATION'],
  DISTRIBUTION: ['DISTRIBUTION_GO_GO', 'DISTRIBUTION_SLOW_GO', 'DISTRIBUTION_NO_GO'],
};

export const ACCOUNT_TYPES = ['SINGLE', 'JOINT', 'IRA', 'ROTH_IRA', 'OTHER'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/**
 * The three tax treatments RIG sorts money into ("tax funnels"): after-tax
 * money in a taxable account, pre-tax money (IRA, 401k), and tax-free (Roth).
 */
export const TAX_FUNNELS = ['TAXABLE', 'PRE_TAX', 'TAX_FREE'] as const;
export type TaxFunnel = (typeof TAX_FUNNELS)[number];

/** What a new account of each type starts as. "Other" is a guess the advisor should check. */
export const DEFAULT_TAX_FUNNEL: Record<AccountType, TaxFunnel> = {
  SINGLE: 'TAXABLE',
  JOINT: 'TAXABLE',
  IRA: 'PRE_TAX',
  ROTH_IRA: 'TAX_FREE',
  OTHER: 'TAXABLE',
};

/** Federal marginal brackets, as whole percents. Pending RIG's version of the profile sheet. */
export const TAX_BRACKETS = [10, 12, 22, 24, 32, 35, 37] as const;

/**
 * The concerns an advisor can tick for one person (US-27). A person carries any
 * combination of them, so there is no 'NONE' — an empty list is how "nothing
 * reported" is written down.
 */
export const HEALTH_CONCERNS = ['CANCER', 'STROKE', 'HEART', 'OTHER'] as const;
export type HealthConcern = (typeof HEALTH_CONCERNS)[number];

export const ASSET_CLASSES = [
  'CASH',
  'FIXED_INCOME',
  'EQUITY',
  'REAL_ASSET',
  'ALTERNATIVE',
] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export interface Person {
  readonly role: 'CLIENT' | 'SPOUSE';
  /** Year only. Age is all the planning needs; a full date of birth is PII. */
  readonly birthYear: number | null;
  /** Null until the advisor picks one. */
  readonly gender: Gender | null;
  /** Any combination, kept in HEALTH_CONCERNS order. Empty means nothing reported. */
  readonly healthConcerns: readonly HealthConcern[];
  /**
   * What OTHER means for this person, so US-28 can pass it to the life
   * expectancy estimate. Empty unless OTHER is selected. A description of a
   * condition and nothing else — never anything identifying (ADR 0006).
   */
  readonly healthConcernOther: string;
  /** The age the plan has to last to. Null until estimated or typed. */
  readonly lifeExpectancyAge: number | null;
  /** Null exactly when lifeExpectancyAge is. */
  readonly lifeExpectancySource: LifeExpectancySource | null;
}

/**
 * Everything the life expectancy estimate is given (US-28). Age rather than
 * birth year, and nothing that identifies the person: no case number, no
 * initials (ADR 0006).
 */
export interface LifeExpectancyRequest {
  readonly age: number;
  readonly gender: Gender;
  readonly healthConcerns: readonly HealthConcern[];
  /** The OTHER description, or ''. */
  readonly healthConcernOther: string;
}

export interface LifeExpectancyEstimate {
  readonly lifeExpectancyAge: number;
  /** One or two sentences from the model on how it got there. */
  readonly explanation: string;
  /** The model that answered, for the record. */
  readonly model: string;
}

/**
 * The money in one fund in one account. Dollars (cents), not a weight: the
 * advisor can type either the dollars or the percent, and a typed dollar
 * amount has to stay exact. The percent is worked out from the account's
 * amount to invest.
 */
export interface AccountLine {
  readonly tickerSymbol: string;
  readonly amountCents: Cents;
  /**
   * The shares in this fund, in millionths of a share, since statements and
   * mutual funds hold fractions. This is the record: amountCents is these at
   * the last price. Null only until a fund placed by dollars or weight has a
   * price to turn into shares.
   */
  readonly sharesMicros: number | null;
}

/**
 * One account (RIG, 10/26: they allocate by account, not by bucket). Its
 * advisory fee is held as cash and counts toward Now; the app works that out
 * from the balance and RIG's tiers, so it is not stored here. The rest of the
 * balance is invested in `lines`, usually filled from one model and then
 * adjusted or added to. Each fund counts toward its ticker's default bucket.
 */
export interface Account {
  readonly id: string;
  readonly accountType: AccountType;
  readonly taxFunnel: TaxFunnel;
  /** Last four only, as RIG masks them today. */
  readonly maskedNumber: string;
  /** The funds at the last price plus cash not in a fund. Typing it sets the cash. */
  readonly balanceCents: Cents;
  /** The model the funds were filled from, or null when they were picked by hand. */
  readonly modelId: string | null;
  /**
   * When the funds were last filled from the model (ISO timestamp). A model
   * saved after this is one the account has not caught up with. Null or absent
   * for an account filled before this was recorded.
   */
  readonly modelFilledAt?: string | null;
  /**
   * The funds and the money in each. Need not add up to the amount to invest,
   * so a half-finished case can still be saved; the difference shows as left
   * to allocate (or over).
   */
  readonly lines: readonly AccountLine[];
  /**
   * Whole share counts locked in for this account's proposal (US-21). Empty
   * until the advisor locks the proposal in; not recalculated on save.
   */
  readonly proposalShares: readonly ProposalShare[];
}

/**
 * One locked-in position: how many whole shares of a ticker the proposal puts
 * in one bucket of one account, and the price they were worked out at.
 */
export interface ProposalShare {
  readonly bucket: BucketType;
  readonly tickerSymbol: string;
  readonly shares: number;
  /** Price per share when locked in. Today's value uses the ticker's current price. */
  readonly priceCents: Cents;
}

/** One ticker in a model. Basis points: 100 is 1%, and a model's lines add up to 10000. */
export interface ModelLine {
  readonly tickerSymbol: string;
  readonly weightBps: number;
}

/**
 * A model portfolio: which tickers, in what proportions, for a whole account
 * (a 60/40 model puts its bonds in Soon and its stocks in Later through each
 * ticker's default bucket). RIG builds these in YCharts and they change
 * quarterly, so these are data an administrator edits. A "custom model" is
 * just another one of these.
 */
/** The longest model name the API takes. */
export const MODEL_NAME_MAX = 200;

export interface ModelPortfolio {
  readonly id: string;
  readonly name: string;
  /** The funnel this model is meant for, or null for any. Only used to sort the dropdown. */
  readonly taxFunnel: TaxFunnel | null;
  readonly lines: readonly ModelLine[];
  /** When the model was last saved (ISO timestamp). Set by the server. */
  readonly updatedAt?: string;
}

/**
 * Several reference changes saved at once, all or nothing: what importing
 * RIG's model spreadsheet or a custodian export needs before the models or
 * the account can refer to the tickers.
 */
export interface ImportRequest {
  /** Added; one already in the universe is left as it is. */
  readonly newTickers: readonly Ticker[];
  /** Prices from a statement, exact (millionths of a dollar), stamped with today's date. */
  readonly prices: readonly { readonly symbol: string; readonly priceMicros: number }[];
  /** Added, or replacing the lines of the model with the same name. Ids are ignored. */
  readonly models: readonly ModelPortfolio[];
}

/** The whole universe and every model after an import, for the screens to show. */
export interface ImportResult {
  readonly tickers: readonly Ticker[];
  readonly models: readonly ModelPortfolio[];
}

/**
 * One position in one account, and the bucket it counts toward. Worked out
 * from the account's funds and the advisory fee cash every time, never stored
 * or sent to the API.
 */
export interface Holding {
  readonly accountId: string;
  readonly bucket: BucketType;
  /** A fund's ticker, or null for the account's advisory fee cash. */
  readonly tickerSymbol: string | null;
  readonly marketValueCents: Cents;
}

export interface Ticker {
  readonly symbol: string;
  /** The fund's name, when known: "Fidelity 500 Index Fund" for FXAIX. */
  readonly name: string | null;
  readonly assetClass: AssetClass;
  readonly defaultBucket: BucketType;
  /**
   * Price per share (US-21), from Market Data, a statement, or typed on the
   * Tickers screen. Null when there is none yet; shares cannot be worked out
   * for this ticker until then.
   */
  readonly priceCents: Cents | null;
  /**
   * The exact price, in millionths of a dollar ($53.0092 is 53_009_200), as
   * a statement or quote gives it. priceCents is this rounded; shares held
   * are valued at this one so they match the statement. Set together with
   * priceCents by the server.
   */
  readonly priceMicros: number | null;
  /** The day the price was last changed, YYYY-MM-DD. Set by the server. */
  readonly priceAsOf: string | null;
}

/**
 * One row of RIG's advisory fee schedule (US-19). A balance at or above
 * `minBalanceCents`, and below the next row's, is charged `rateBps` on all of
 * it. The schedule always has a row starting at 0.
 */
export interface AdvisoryFeeTier {
  readonly minBalanceCents: Cents;
  /** Basis points: 125 is 1.25%. */
  readonly rateBps: number;
}

/** What the Settings screen shows. The OpenAI key itself is never sent back. */
export interface AppSettings {
  readonly openAiKeyConfigured: boolean;
  /** False in development, where the key comes from .env. */
  readonly openAiKeyEditable: boolean;
  readonly openAiModel: string;
  /** Live prices: the same two answers, for the Market Data key. */
  readonly marketDataKeyConfigured: boolean;
  readonly marketDataKeyEditable: boolean;
  readonly thresholds: AlertThresholds;
}

/** When an account's alerts go off. Changed on the Settings screen. */
export interface AlertThresholds {
  /** Cash beyond the account's cash target, as basis points of its balance, that calls for a rebalance. */
  readonly cashExcessBps: number;
  /** How far any fund's weight can move from its model, in basis points, before it shows as drifted. */
  readonly driftBps: number;
  /**
   * The report's spending guardrail (RIG's Bucket Deliverable, cell D31): a year's withdrawals as a
   * share of total assets. At or under this it is green.
   */
  readonly guardrailGreenMaxBps: number;
  /** At or over this it is red; between the two, yellow. */
  readonly guardrailRedMinBps: number;
}

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  cashExcessBps: 500,
  driftBps: 100,
  guardrailGreenMaxBps: 350,
  guardrailRedMinBps: 700,
};

export type Light = 'GREEN' | 'YELLOW' | 'RED';

/** One bucket on the client-facing report. */
export interface ReportBucket {
  readonly bucket: BucketType;
  readonly title: string;
  /** RIG's wording under the title: "Safe & Liquid". */
  readonly subtitle: string;
  /** What the accounts hold in this bucket. */
  readonly actualCents: Cents;
  /** What the bucket is for, in RIG's words, with what the plan sets aside for it (null when it has no amount). */
  readonly lines: readonly { readonly label: string; readonly amountCents: Cents | null }[];
}

export interface ReportWithdrawal {
  readonly label: string;
  readonly amountCents: Cents;
}

/**
 * The bucket report as generated: its own numbers, frozen. It never points
 * back into the case, so later edits and price moves leave it as it was.
 */
export interface ReportSnapshot {
  /** 1: 0.1.6, with a stoplight per bucket (no longer shown). 2: the spending guardrail light. */
  readonly version: 1 | 2;
  readonly clientNumber: string;
  readonly initials: string;
  readonly lifeStageLabel: string;
  readonly planYears: number | null;
  readonly totalCents: Cents;
  readonly buckets: readonly ReportBucket[];
  readonly accounts: readonly {
    readonly label: string;
    readonly nowCents: Cents;
    readonly soonCents: Cents;
    readonly laterCents: Cents;
    readonly balanceCents: Cents;
  }[];
  readonly guardrails: {
    /** The yearly spending budget as basis points of total assets (RIG uses 5.3%). */
    readonly budgetBps: number;
    readonly budgetCents: Cents;
    readonly withdrawals: readonly ReportWithdrawal[];
    readonly totalWithdrawalsCents: Cents;
    readonly remainingCents: Cents;
    /** The light's limits when the report was made. Missing on 0.1.6 reports, which use the defaults. */
    readonly greenMaxBps?: number;
    readonly redMinBps?: number;
  };
}

export interface ClientReport {
  readonly id: string;
  readonly createdAt: string;
  readonly snapshot: ReportSnapshot;
}

/** A file of cases to carry to another computer. */
export interface CaseTransferFile {
  readonly kind: 'ai4rig-cases';
  readonly version: 1;
  readonly exportedAt: string;
  readonly cases: readonly ClientCase[];
  /** Each case's saved reports, by client number. */
  readonly reports: Readonly<Record<string, readonly ClientReport[]>>;
  /** Every ticker and model the cases use, so the other computer can have them too. */
  readonly tickers: readonly Ticker[];
  readonly models: readonly ModelPortfolio[];
}

/** What to do with a case whose number is already on this computer. */
export type ImportChoice = 'SKIP' | 'REPLACE' | 'COPY';

export interface ImportCasesRequest {
  readonly file: CaseTransferFile;
  /** By client number. A conflict with no choice is skipped. */
  readonly choices: Readonly<Record<string, ImportChoice>>;
  /** True to only report what would happen. */
  readonly dryRun: boolean;
}

export interface ImportCasesResult {
  /** Numbers in the file not on this computer, and so added as they are. */
  readonly added: readonly string[];
  /** Numbers already here, before any choice. */
  readonly conflicts: readonly string[];
  readonly replaced: readonly string[];
  /** Old number to the new number the copy was given. */
  readonly copied: Readonly<Record<string, string>>;
  readonly skipped: readonly string[];
  /** Where the database was copied before importing. Null on a dry run. */
  readonly backupPath: string | null;
}

/** What to look up. Left empty, the whole universe, looking now. */
export interface PriceRefreshRequest {
  readonly symbols?: readonly string[];
  /** Skip funds already looked up today, for a refresh nobody asked for by hand. */
  readonly skipCheckedToday?: boolean;
}

export interface PriceRefreshResult {
  /** The whole universe after the refresh, for the screens to show. */
  readonly tickers: readonly Ticker[];
  /** Priced from the market just now. */
  readonly updated: readonly string[];
  /** Those whose price is different from the one already saved. */
  readonly changed: readonly string[];
  /** Cash funds the market had no price for, now at $1.00. */
  readonly assumedCash: readonly string[];
  /** No price found. These keep whatever price they had. */
  readonly notFound: readonly string[];
}

export interface BucketDefinition {
  readonly bucket: BucketType;
  readonly label: string;
  readonly horizonMonths: number;
  readonly purposeText: string;
}

/**
 * The target split for one client.
 *
 * Computed from that client's worksheet inputs, not looked up from a table per
 * life stage. RIG confirmed this by email: "This will be calculated using the
 * inputs we provided on the attached spreadsheet."
 *
 * Life stage does not scale the result. It describes which inputs are non-zero:
 * an early accumulator has no income gap, no Social Security bridge, and no
 * forced withdrawals, so Soon comes out small on its own.
 *
 * The spike report's conceptual model has AllocationTarget as a stored table
 * keyed by life stage. That predates RIG's answer and is superseded by this.
 */
export interface AllocationTarget {
  readonly lifeStage: LifeStage;
  readonly nowCents: Cents;
  readonly soonCents: Cents;
  readonly laterCents: Cents;
  readonly nowPct: number;
  readonly soonPct: number;
  readonly laterPct: number;
}

export interface PlannedExpense {
  readonly id: string;
  readonly label: string;
  readonly costCents: Cents;
}

/** An annual amount held for a number of years. `multiplier` is the 1.15 tax gross-up. */
export interface GapEntry {
  readonly id: string;
  readonly label: string;
  readonly annualAmountCents: Cents;
  readonly years: number;
  readonly multiplier: number;
}

export interface NowInputs {
  readonly monthlyIncomeDrawCents: Cents;
  readonly incomeDrawMonths: number;
  readonly bankReserveCents: Cents;
  readonly plannedExpenses: readonly PlannedExpense[];
}

export interface SoonInputs {
  readonly annualIncomeGapCents: Cents;
  readonly incomeGapYears: number;
  readonly socialSecurityBridges: readonly GapEntry[];
  readonly healthcareGaps: readonly GapEntry[];
  readonly miscellaneousCosts: readonly PlannedExpense[];
  readonly forcedWithdrawals: readonly GapEntry[];
  readonly conservativeReserveCents: Cents;
}

export interface ClientCase {
  readonly clientNumber: string;
  /** Display label only, never a key. */
  readonly initials: string;
  readonly planNumber: number;
  readonly people: readonly Person[];
  readonly moneyCyclePhase: MoneyCyclePhase;
  readonly lifeStage: LifeStage;
  /** A value from TAX_BRACKETS, or null if not entered. */
  readonly taxBracketPct: number | null;
  readonly accounts: readonly Account[];
  readonly cashOnHandCents: Cents;
  readonly spareTireCents: Cents;
  readonly nowInputs: NowInputs;
  readonly soonInputs: SoonInputs;
  /**
   * When the advisor last locked in the proposal's share counts (US-21), or
   * null if never. Each account's proposalShares hold what was locked.
   */
  readonly proposalLockedAt: string | null;
  readonly updatedAt: string;
}

export interface ClientSummary {
  readonly clientNumber: string;
  readonly initials: string;
  readonly lifeStage: LifeStage;
  readonly updatedAt: string;
}
