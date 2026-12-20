import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { metaApi } from '../api/services';
import { BERTH_TYPES, CLASSES, FOOD_CHOICES, PAYMENT_METHODS, QUOTAS, RULES, TRAIN_TYPES } from '../utils/constants';

// Reference data (classes, quotas, food options...). Starts with bundled defaults
// and is refreshed from GET /api/meta so the UI follows the backend configuration.

const MetaContext = createContext(null);

const DEFAULTS = {
  classes: CLASSES,
  quotas: QUOTAS,
  berthTypes: BERTH_TYPES,
  foodChoices: FOOD_CHOICES,
  paymentMethods: PAYMENT_METHODS,
  trainTypes: TRAIN_TYPES,
  rules: RULES,
};

export function MetaProvider({ children }) {
  const [meta, setMeta] = useState(DEFAULTS);

  useEffect(() => {
    metaApi
      .get()
      .then((data) => {
        const next = {};
        for (const key of Object.keys(DEFAULTS)) {
          const incoming = data?.[key];
          if (Array.isArray(incoming) ? incoming.length : incoming && typeof incoming === 'object') next[key] = incoming;
        }
        setMeta((current) => ({ ...current, ...next }));
      })
      .catch(() => {
        /* keep bundled defaults when the backend has no /meta endpoint */
      });
  }, []);

  const value = useMemo(() => {
    const classByCode = Object.fromEntries(meta.classes.map((c) => [c.code, c]));
    const quotaByCode = Object.fromEntries(meta.quotas.map((q) => [q.code, q]));
    const typeByCode = Object.fromEntries(meta.trainTypes.map((t) => [t.code, t]));
    return {
      ...meta,
      classInfo: (code) => classByCode[code],
      classLabel: (code) => classByCode[code]?.label ?? code,
      quotaInfo: (code) => quotaByCode[code],
      quotaLabel: (code) => quotaByCode[code]?.label ?? code,
      hasCatering: (trainType) => Boolean(typeByCode[trainType]?.catering),
      foodLabel: (code) => meta.foodChoices.find((f) => f.code === code)?.label ?? code,
    };
  }, [meta]);

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}

export const useMeta = () => useContext(MetaContext);
