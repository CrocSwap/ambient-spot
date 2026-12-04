import React, { createContext, useContext, useEffect, useMemo } from 'react';
import {
    dexBalanceMethodsIF,
    useExchangePrefs,
} from '../App/hooks/useExchangePrefs';
import { favePoolsMethodsIF, useFavePools } from '../App/hooks/useFavePools';
import { skipConfirmIF, useSkipConfirm } from '../App/hooks/useSkipConfirm';
import { SlippageMethodsIF, useSlippage } from '../App/hooks/useSlippage';
import { IS_LOCAL_ENV } from '../ambient-utils/constants';
import { getMoneynessRank } from '../ambient-utils/dataLayer';
import { TradeDataContext } from './TradeDataContext';

export interface UserPreferenceContextIF {
    favePools: favePoolsMethodsIF;
    swapSlippage: SlippageMethodsIF;
    mintSlippage: SlippageMethodsIF;
    repoSlippage: SlippageMethodsIF;
    dexBalSwap: dexBalanceMethodsIF;
    dexBalLimit: dexBalanceMethodsIF;
    dexBalRange: dexBalanceMethodsIF;
    bypassConfirmSwap: skipConfirmIF;
    bypassConfirmLimit: skipConfirmIF;
    bypassConfirmRange: skipConfirmIF;
    bypassConfirmRepo: skipConfirmIF;
    cssDebug: {
        cache: (k: string, v: string) => void;
        check: (k: string) => string | undefined;
    };
}

export const UserPreferenceContext = createContext(
    {} as UserPreferenceContextIF,
);

export const UserPreferenceContextProvider = (props: {
    children: React.ReactNode;
}) => {
    const {
        tokenA,
        tokenB,
        baseToken,
        quoteToken,
        setDenomInBase,
        isDenomBase,
        didUserFlipDenom,
    } = useContext(TradeDataContext);

    const isBaseTokenMoneynessGreaterOrEqual =
        getMoneynessRank(baseToken.symbol) -
            getMoneynessRank(quoteToken.symbol) >=
        0;

    function updateDenomIsInBase() {
        // we need to know if the denom token is base or quote
        // currently the denom token is the cheaper one by default
        // ergo we need to know if the cheaper token is base or quote
        // whether pool price is greater or less than 1 indicates which is more expensive
        // if pool price is < 0.1 then denom token will be quote (cheaper one)
        // if pool price is > 0.1 then denom token will be base (also cheaper one)
        // then reverse if didUserToggleDenom === true

        const _isDenomInBase = isBaseTokenMoneynessGreaterOrEqual
            ? didUserFlipDenom
            : !didUserFlipDenom;

        return _isDenomInBase;
    }
    useEffect(() => {
        const _isDenomBase = updateDenomIsInBase();
        if (_isDenomBase !== undefined) {
            if (isDenomBase !== _isDenomBase) {
                IS_LOCAL_ENV && console.debug('denomination changed');
                setDenomInBase(_isDenomBase);
            }
        }
    }, [
        didUserFlipDenom,
        tokenA.address,
        tokenA.chainId,
        tokenB.address,
        tokenB.chainId,
        isBaseTokenMoneynessGreaterOrEqual,
    ]);
    /* ------------------------------------------ END USER PREFERENCES CONTEXT ------------------------------------------ */

    const cssDebugMap = new Map();
    function cacheCSSProperty(k: string, v: string): void {
        cssDebugMap.set(k, v);
    }
    function checkCSSPropertyCache(k: string): string | undefined {
        return cssDebugMap.get(k);
    }

    const userPreferencesProps: UserPreferenceContextIF = {
        favePools: useFavePools(),
        swapSlippage: useSlippage('swap'),
        mintSlippage: useSlippage('mint'),
        repoSlippage: useSlippage('repo'),
        dexBalSwap: useExchangePrefs('swap'),
        dexBalLimit: useExchangePrefs('limit'),
        dexBalRange: useExchangePrefs('range'),
        bypassConfirmSwap: useSkipConfirm('swap'),
        bypassConfirmLimit: useSkipConfirm('limit'),
        bypassConfirmRange: useSkipConfirm('range'),
        bypassConfirmRepo: useSkipConfirm('repo'),
        cssDebug: {
            cache: cacheCSSProperty,
            check: checkCSSPropertyCache,
        },
    };

    // Memoize the object being passed to context. This assumes that all of the individual top-level values
    // in the userPreferencesProps object are themselves correctly memo-ized at the object level. E.g. the
    // value from `useSlippage()` or `useSkipConfirm()` should be a new object reference if and only if their
    // content needs to be updated
    const userPreferences = useMemo(
        () => userPreferencesProps,
        [...Object.values(userPreferencesProps)],
    );

    return (
        <UserPreferenceContext value={userPreferences}>
            {props.children}
        </UserPreferenceContext>
    );
};
