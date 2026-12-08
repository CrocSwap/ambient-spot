import { CrocEnv, bigIntToFloat, toDisplayPrice } from '@crocswap-libs/sdk';
import {
    PoolQueryFn,
    getFormattedNumber,
    getMoneynessRank,
    getUnicodeCharacter,
    isETHorStakedEthToken,
} from '..';
import {
    FetchContractDetailsFn,
    TokenPriceFn,
    findKnownTokenDecimalsByAddress,
    findKnownTokenPriceByAddress,
} from '../../api';
import {
    ZERO_ADDRESS,
    ethereumMainnet,
    excludedTokenAddressesLowercase,
} from '../../constants';
import { MAINNET_TOKENS } from '../../constants/networks/ethereumMainnet';
import { PoolIF, PoolStatsServerIF, TokenIF } from '../../types';
import { memoizeCacheQueryFn } from './memoizePromiseFn';
import { GcgoProvider } from '../../../utils/gcgoProvider';

const getLiquidityFee = async (
    base: string,
    quote: string,
    poolIdx: number,
    chainId: string,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
): Promise<number | undefined> => {
    return gcgo
        .poolStats({
            base: base,
            quote: quote,
            poolIdx: poolIdx,
            chainId: chainId,
        })
        .then((poolStats: PoolStatsServerIF) => {
            return poolStats.feeRate;
        })
        .catch(() => {
            return undefined;
        });
};

const fetchPoolStats = async (
    chainId: string,
    base: string,
    quote: string,
    poolIdx: number,
    _cacheTimeTag: number | string,
    gcgo: GcgoProvider,
    histTime?: number,
): Promise<PoolStatsServerIF | undefined> => {
    if (histTime) {
        return gcgo
            .poolStats({
                chainId: chainId,
                base: base,
                quote: quote,
                poolIdx: poolIdx,
                histTime: histTime,
            })
            .then((poolStats: PoolStatsServerIF) => {
                return poolStats;
            });
    } else {
        return gcgo
            .poolStats({
                chainId: chainId,
                base: base,
                quote: quote,
                poolIdx: poolIdx,
            })
            .then((poolStats: PoolStatsServerIF) => {
                return poolStats;
            });
    }
};

const fetchAllPoolStats = async (
    chainId: string,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
    with24hPrices?: boolean,
): Promise<PoolStatsServerIF[] | undefined> => {
    return gcgo.allPoolStats({
        chainId: chainId.toLowerCase(),
        with24hPrices,
    });
};

export async function expandPoolStats(
    pool: PoolIF,
    crocEnv: CrocEnv,
    cachedFetchTokenPrice: TokenPriceFn,
    cachedTokenDetails: FetchContractDetailsFn,
    cachedQuerySpotPrice: PoolQueryFn,
    tokenList: TokenIF[],
    enableTotalSupply?: boolean,
): Promise<PoolIF> {
    const provider = (await crocEnv.context).provider;
    const isActiveNetworkMonad = pool.chainId === '0x279f';
    const DEFAULT_DECIMALS = 18;
    const poolPriceCacheTime = Math.floor(Date.now() / 10000);

    // Lookup token data in token list
    const baseTokenListed = tokenList.find(
        (t) => t.address.toLowerCase() === pool.base.toLowerCase(),
    );
    const quoteTokenListed = tokenList.find(
        (t) => t.address.toLowerCase() === pool.quote.toLowerCase(),
    );

    // Extract already known values
    const baseUsdPrice =
        pool.baseUsdPrice ||
        (await cachedFetchTokenPrice(pool.base, pool.chainId))?.usdPrice;
    const quoteUsdPrice =
        pool.quoteUsdPrice ||
        (await cachedFetchTokenPrice(pool.quote, pool.chainId))?.usdPrice;

    const baseTokenDecimals = baseTokenListed?.decimals ?? DEFAULT_DECIMALS;
    const quoteTokenDecimals = quoteTokenListed?.decimals ?? DEFAULT_DECIMALS;

    // Fetch missing details only if necessary
    const [baseTokenDetails, quoteTokenDetails] = await Promise.all([
        baseTokenListed
            ? null
            : cachedTokenDetails(provider, pool.base, pool.chainId),
        quoteTokenListed
            ? null
            : cachedTokenDetails(provider, pool.quote, pool.chainId),
    ]);

    const baseDecimals =
        baseTokenDecimals ?? baseTokenDetails?.decimals ?? DEFAULT_DECIMALS;
    const quoteDecimals =
        quoteTokenDecimals ?? quoteTokenDetails?.decimals ?? DEFAULT_DECIMALS;

    // Fetch total supply only if required and missing
    const [baseTotalSupplyBigInt, quoteTotalSupplyBigInt] = await Promise.all([
        enableTotalSupply && pool.base !== ZERO_ADDRESS
            ? (baseTokenListed?.totalSupply ?? baseTokenDetails?.totalSupply)
            : undefined,
        enableTotalSupply
            ? (quoteTokenListed?.totalSupply ?? quoteTokenDetails?.totalSupply)
            : undefined,
    ]);

    const baseTotalSupplyNum = baseTotalSupplyBigInt
        ? bigIntToFloat(baseTotalSupplyBigInt)
        : undefined;
    const quoteTotalSupplyNum = quoteTotalSupplyBigInt
        ? bigIntToFloat(quoteTotalSupplyBigInt)
        : undefined;

    // Fetch ETH price only if needed
    const ethPricePromise = cachedFetchTokenPrice(
        MAINNET_TOKENS.ETH.address,
        ethereumMainnet.chainId,
    );
    const ethPrice =
        isETHorStakedEthToken(pool.base, pool.chainId) ||
        isETHorStakedEthToken(pool.quote, pool.chainId)
            ? (await ethPricePromise)?.usdPrice
            : undefined;

    // Get spot price, avoiding unnecessary calls
    const spotPrice = isActiveNetworkMonad
        ? pool.lastPriceSwap
        : await cachedQuerySpotPrice(
              crocEnv,
              pool.base,
              pool.quote,
              pool.chainId,
              poolPriceCacheTime,
          );

    // Compute display price
    const displayPoolPriceInBase = toDisplayPrice(
        spotPrice || pool.lastPriceSwap || 0,
        baseDecimals,
        quoteDecimals,
    );

    // Compute base & quote prices efficiently
    const basePrice =
        baseUsdPrice ||
        (isETHorStakedEthToken(pool.base, pool.chainId)
            ? ethPrice || 0
            : quoteUsdPrice && displayPoolPriceInBase
              ? quoteUsdPrice / displayPoolPriceInBase
              : 0);
    const quotePrice =
        quoteUsdPrice ||
        (isETHorStakedEthToken(pool.quote, pool.chainId)
            ? ethPrice || 0
            : baseUsdPrice
              ? baseUsdPrice * displayPoolPriceInBase
              : 0);

    return decoratePoolStats(
        pool,
        baseDecimals,
        quoteDecimals,
        baseTotalSupplyNum,
        quoteTotalSupplyNum,
        basePrice,
        quotePrice,
        displayPoolPriceInBase,
    );
}

function decoratePoolStats(
    pool: PoolIF,
    baseDecimals: number,
    quoteDecimals: number,
    baseTotalSupplyNum: number | undefined,
    quoteTotalSupplyNum: number | undefined,
    basePrice: number,
    quotePrice: number,
    displayPoolPriceInBase: number,
): PoolIF {
    const stats = Object.assign({}, pool) as PoolIF;
    stats.baseTvlDecimal = (pool.baseTvl || 0) / Math.pow(10, baseDecimals);
    stats.quoteTvlDecimal = (pool.quoteTvl || 0) / Math.pow(10, quoteDecimals);
    stats.baseVolumeDecimal =
        (pool.baseVolume || 0) / Math.pow(10, baseDecimals);
    const baseVolumeDecimal24hAgo =
        (pool.baseVolume24hAgo || 0) / Math.pow(10, baseDecimals);
    stats.quoteVolumeDecimal =
        (pool.quoteVolume || 0) / Math.pow(10, quoteDecimals);
    const quoteVolumeDecimal24hAgo =
        (pool.quoteVolume24hAgo || 0) / Math.pow(10, quoteDecimals);
    stats.baseFeeDecimal = (pool.baseFees || 0) / Math.pow(10, baseDecimals);
    const baseFeeDecimal24hAgo =
        (pool.baseFees24hAgo || 0) / Math.pow(10, baseDecimals);
    stats.quoteFeeDecimal = (pool.quoteFees || 0) / Math.pow(10, quoteDecimals);
    const quoteFeeDecimal24hAgo =
        (pool.quoteFees24hAgo || 0) / Math.pow(10, quoteDecimals);

    stats.baseFdvUsd = baseTotalSupplyNum
        ? (baseTotalSupplyNum / Math.pow(10, baseDecimals)) * basePrice
        : undefined;
    stats.quoteFdvUsd = quoteTotalSupplyNum
        ? (quoteTotalSupplyNum / Math.pow(10, quoteDecimals)) * quotePrice
        : undefined;

    stats.baseUsdPrice = basePrice;
    stats.quoteUsdPrice = quotePrice;
    stats.baseTvlUsd = stats.baseTvlDecimal * basePrice;
    stats.quoteTvlUsd = stats.quoteTvlDecimal * quotePrice;
    stats.baseVolumeUsd = stats.baseVolumeDecimal * basePrice;
    const baseVolumeUsd24hAgo = baseVolumeDecimal24hAgo * basePrice;
    stats.quoteVolumeUsd = stats.quoteVolumeDecimal * quotePrice;
    const quoteVolumeUsd24hAgo = quoteVolumeDecimal24hAgo * quotePrice;
    stats.baseFeeUsd = stats.baseFeeDecimal * basePrice;
    stats.quoteFeeUsd = stats.quoteFeeDecimal * quotePrice;

    stats.tvlTotalUsd = stats.baseTvlUsd + stats.quoteTvlUsd;
    stats.volumeTotalUsd = (stats.baseVolumeUsd + stats.quoteVolumeUsd) / 2.0;
    const volumeTotalUsd24hAgo =
        (baseVolumeUsd24hAgo + quoteVolumeUsd24hAgo) / 2.0;
    stats.volumeChange24h = stats.volumeTotalUsd - volumeTotalUsd24hAgo;
    stats.feesTotalUsd = stats.baseFeeUsd + stats.quoteFeeUsd;
    const feesTotalUsd24hAgo =
        baseFeeDecimal24hAgo * basePrice + quoteFeeDecimal24hAgo * quotePrice;
    stats.feesChange24h = stats.feesTotalUsd - feesTotalUsd24hAgo;

    const baseMoneyness: number = getMoneynessRank(pool.baseToken.symbol);
    const quoteMoneyness: number = getMoneynessRank(pool.quoteToken.symbol);

    const shouldInvert = baseMoneyness < quoteMoneyness;
    stats.isBaseTokenMoneynessGreaterOrEqual = baseMoneyness >= quoteMoneyness;

    stats.priceChange24h =
        pool.priceSwap24hAgo &&
        pool.lastPriceSwap &&
        pool.priceSwap24hAgo > 0 &&
        pool.lastPriceSwap > 0
            ? shouldInvert
                ? pool.priceSwap24hAgo / pool.lastPriceSwap - 1.0
                : pool.lastPriceSwap / pool.priceSwap24hAgo - 1.0
            : undefined;

    if (stats.priceChange24h === undefined) {
        stats.priceChangePercentString = '';
    } else if (stats.priceChange24h * 100 >= 0.01) {
        stats.priceChangePercentString =
            '+' +
            (stats.priceChange24h * 100).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }) +
            '%';
        stats.isPoolPriceChangePositive = true;
    } else if (stats.priceChange24h * 100 <= -0.01) {
        stats.priceChangePercentString =
            (stats.priceChange24h * 100).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }) + '%';
        stats.isPoolPriceChangePositive = false;
    } else {
        stats.priceChangePercentString = 'No Change';
        stats.isPoolPriceChangePositive = true;
    }

    stats.apr =
        stats.feesChange24h && stats.tvlTotalUsd
            ? (stats.feesChange24h / stats.tvlTotalUsd) * 100 * 365
            : undefined;

    stats.displayPrice = stats.isBaseTokenMoneynessGreaterOrEqual
        ? displayPoolPriceInBase
        : 1 / displayPoolPriceInBase;

    const baseTokenCharacter = getUnicodeCharacter(pool.baseToken.symbol);
    const quoteTokenCharacter = getUnicodeCharacter(pool.quoteToken.symbol);
    const characterByMoneyness = stats.isBaseTokenMoneynessGreaterOrEqual
        ? baseTokenCharacter
        : quoteTokenCharacter;

    stats.displayPriceString =
        characterByMoneyness +
        getFormattedNumber({
            value: stats.displayPrice,
            abbrevThreshold: 10000000, // use 'm', 'b' format > 10m
        });

    const tokenPriceForUsd = stats.isBaseTokenMoneynessGreaterOrEqual
        ? stats.baseUsdPrice || 0
        : stats.quoteUsdPrice || 0;

    stats.usdPriceMoneynessBased = (stats.displayPrice || 0) * tokenPriceForUsd;

    stats.name = stats.isBaseTokenMoneynessGreaterOrEqual
        ? `${pool.quoteToken.symbol} / ${pool.baseToken.symbol}`
        : `${pool.baseToken.symbol} / ${pool.quoteToken.symbol}`;

    return stats;
}

const get24hChange = async (
    chainId: string,
    baseToken: string,
    quoteToken: string,
    poolIdx: number,
    denomInBase: boolean,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
): Promise<number | undefined> => {
    const nowQuery = gcgo
        .poolStats({
            chainId: chainId,
            base: baseToken,
            quote: quoteToken,
            poolIdx: poolIdx,
        })
        .then((poolStats: PoolStatsServerIF) => {
            return poolStats.lastPriceSwap;
        });

    const ydayTime = Math.floor(Date.now() / 1000 - 24 * 3600);
    const ydayQuery = gcgo
        .poolStats({
            chainId: chainId,
            base: baseToken,
            quote: quoteToken,
            poolIdx: poolIdx,
            histTime: ydayTime,
        })
        .then((poolStats: PoolStatsServerIF) => {
            return poolStats.lastPriceSwap;
        });

    const ydayPrice = await ydayQuery;
    const nowPrice = await nowQuery;

    if (ydayPrice && nowPrice && ydayPrice > 0 && nowPrice > 0) {
        return denomInBase
            ? ydayPrice / nowPrice - 1.0
            : nowPrice / ydayPrice - 1.0;
    } else {
        return 0.0;
    }
};

interface DexAggStatsIF {
    tvlTotalUsd: number;
    volumeTotalUsd: number;
    feesTotalUsd: number;
}

export interface DexTokenAggServerIF {
    tokenAddr: string;
    dexVolume: number;
    dexTvl: number;
    dexFees: number;
    latestTime: number;
}

// fn signature to return chain stats in cumulative form
export async function getChainStats(
    returnAs: 'cumulative',
    chainId: string,
    crocEnv: CrocEnv,
    gcgo: GcgoProvider,
    cachedFetchTokenPrice: TokenPriceFn,
    tokenCount: number,
    activePoolList: PoolIF[] | undefined,
    ambientTokenList?: TokenIF[],
): Promise<DexAggStatsIF | undefined>;

// fn signature to return chain stats as individual data points
export async function getChainStats(
    returnAs: 'expanded',
    chainId: string,
    crocEnv: CrocEnv,
    gcgo: GcgoProvider,
    cachedFetchTokenPrice: TokenPriceFn,
    tokenCount: number,
    activePoolList: PoolIF[] | undefined,
    ambientTokenList?: TokenIF[],
): Promise<DexTokenAggServerIF[] | undefined>;

// overloaded fn to return chain stats in expanded or cumulative form
export async function getChainStats(
    returnAs: 'cumulative' | 'expanded',
    chainId: string,
    crocEnv: CrocEnv,
    gcgo: GcgoProvider,
    cachedFetchTokenPrice: TokenPriceFn,
    tokenCount: number,
    activePoolList: PoolIF[] | undefined,
    ambientTokenList?: TokenIF[],
): Promise<DexAggStatsIF | DexTokenAggServerIF[] | undefined> {
    return gcgo
        .chainStats({
            chainId: chainId,
            tokenCount: tokenCount,
        })
        .then(async (chainStats) => {
            // Filter out excluded addresses
            const filteredData = chainStats.filter(
                (item: { tokenAddr: string }) =>
                    !excludedTokenAddressesLowercase.includes(
                        item.tokenAddr.toLowerCase(),
                    ),
            );

            if (returnAs === 'expanded') {
                return filteredData as DexTokenAggServerIF[];
            } else if (returnAs === 'cumulative') {
                return expandChainStats(
                    filteredData,
                    chainId,
                    crocEnv,
                    cachedFetchTokenPrice,
                    activePoolList,
                    ambientTokenList,
                );
            }
        })
        .catch((e) => {
            console.warn(e);
            return undefined;
        });
}

async function expandChainStats(
    tokenStats: DexTokenAggServerIF[],
    chainId: string,
    crocEnv: CrocEnv,
    cachedFetchTokenPrice: TokenPriceFn,
    activePoolList: PoolIF[] | undefined,
    ambientTokenList?: TokenIF[],
): Promise<DexAggStatsIF> {
    const subAggs = await Promise.all(
        tokenStats.map((t) =>
            expandTokenStats(
                t,
                chainId,
                crocEnv,
                cachedFetchTokenPrice,
                activePoolList,
                ambientTokenList,
            ),
        ),
    );

    const accum = {
        tvlTotalUsd: 0.0,
        volumeTotalUsd: 0.0,
        feesTotalUsd: 0.0,
    };

    subAggs.forEach((s) => {
        accum.tvlTotalUsd += s.tvlTotalUsd;
        accum.feesTotalUsd += s.feesTotalUsd;
        /* Because each trade has two sides and we're summing each token's
         * volume divide by two. This may undercount volume from long tail pairs,
         * because we're only 10 most recent tokens. */
        accum.volumeTotalUsd += s.volumeTotalUsd / 2.0;
    });
    return accum;
}

async function expandTokenStats(
    stats: DexTokenAggServerIF,
    chainId: string,
    crocEnv: CrocEnv,
    cachedFetchTokenPrice: TokenPriceFn,
    activePoolList: PoolIF[] | undefined,
    ambientTokenList?: TokenIF[],
): Promise<DexAggStatsIF> {
    // Try to get decimals from ambientTokenList or activePoolList
    const token = ambientTokenList?.find(
        (t) => t.address.toLowerCase() === stats.tokenAddr.toLowerCase(),
    );

    const decimalsPromise = token?.decimals
        ? Promise.resolve(token.decimals)
        : activePoolList &&
            findKnownTokenDecimalsByAddress(activePoolList, stats.tokenAddr)
          ? Promise.resolve(
                findKnownTokenDecimalsByAddress(
                    activePoolList,
                    stats.tokenAddr,
                ),
            )
          : crocEnv.token(stats.tokenAddr).decimals;

    // Try to get USD price from activePoolList first, then fallback to fetching
    const usdPricePromise =
        activePoolList &&
        findKnownTokenPriceByAddress(activePoolList, stats.tokenAddr)
            ? Promise.resolve(
                  findKnownTokenPriceByAddress(activePoolList, stats.tokenAddr),
              )
            : cachedFetchTokenPrice(stats.tokenAddr, chainId).then(
                  (p) => p?.usdPrice || 0.0,
              );

    // A token whose decimals() or price lookup fails (e.g. spam contracts that
    // revert) contributes nothing, rather than dropping the whole chain total.
    const [decimals, usdPrice] = await Promise.all([
        decimalsPromise,
        usdPricePromise,
    ]).catch(() => [0, 0]);

    // Calculate multiplier once
    const mult = (usdPrice || 0) / Math.pow(10, decimals || 0);
    return {
        tvlTotalUsd: stats.dexTvl * mult,
        volumeTotalUsd: stats.dexVolume * mult,
        feesTotalUsd: stats.dexFees * mult,
    };
}

export type PoolStatsFn = (
    chain: string,
    baseToken: string,
    quoteToken: string,
    poolIdx: number,
    _cacheTimeTag: number | string,
    gcgo: GcgoProvider,
    histTime?: number,
) => Promise<PoolStatsServerIF>;

export type AllPoolStatsFn = (
    chain: string,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
    with24hPrices?: boolean,
) => Promise<PoolIF[]>;

export type Change24Fn = (
    chainId: string,
    baseToken: string,
    quoteToken: string,
    poolIdx: number,
    denomInBase: boolean,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
) => Promise<number | undefined>;

export type LiquidityFeeFn = (
    base: string,
    quote: string,
    poolIdx: number,
    chainId: string,
    gcgo: GcgoProvider,
    _cacheTimeTag: number | string,
) => Promise<number | undefined>;

export function memoizePoolStats(): PoolStatsFn {
    return memoizeCacheQueryFn(fetchPoolStats) as PoolStatsFn;
}

export function memoizeAllPoolStats(): AllPoolStatsFn {
    return memoizeCacheQueryFn(fetchAllPoolStats) as AllPoolStatsFn;
}

export function memoizeGet24hChange(): Change24Fn {
    return memoizeCacheQueryFn(get24hChange) as Change24Fn;
}

export function memoizeGetLiquidityFee(): LiquidityFeeFn {
    return memoizeCacheQueryFn(getLiquidityFee) as LiquidityFeeFn;
}
