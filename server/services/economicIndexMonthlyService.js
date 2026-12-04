/**
 * IPCA e IGP-M MENSAIS do BCB/SGS em `EconomicIndex`.
 *
 * Usados para corrigir o valor de bens físicos (Patrimônio real). Uma linha por
 * série e mês, com `date` = dia 1 do mês de referência (UTC) e `value` = variação
 * % do mês. Não se mistura com a SELIC diária da mesma coleção: série diferente.
 *
 * Regra 13: mês que a fonte não trouxe não é gravado — nem zero, nem repetição
 * do anterior. A valorização interrompe a correção no buraco (fail-closed).
 */
import https from 'https';
import axios from 'axios';
import EconomicIndex from '../models/EconomicIndex.js';
import logger from '../config/logger.js';
import { trackSource } from '../utils/sourceHealth.js';

export const MONTHLY_SERIES = { IPCA: 433, IGPM: 189 };
const REQUEST_TIMEOUT_MS = 8000;
// Variação mensal fora disso é lixo de parse, não inflação brasileira recente.
const MAX_ABS_MONTHLY_PCT = 15;
const RECENT_MONTHS = 12;

const bcbAgent = new https.Agent({ keepAlive: true, minVersion: 'TLSv1.2' });

/** Converte as linhas do SGS (`{ data: 'dd/MM/aaaa', valor: '0,45' }`) em meses válidos. */
export const parseSgsMonthly = (rows) => {
    if (!Array.isArray(rows)) return [];
    const out = [];
    for (const row of rows) {
        const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(row?.data ?? ''));
        const pct = Number(String(row?.valor ?? '').replace(',', '.'));
        if (!match || String(row?.valor ?? '').trim() === '' || !Number.isFinite(pct)) continue;
        if (Math.abs(pct) > MAX_ABS_MONTHLY_PCT) continue;
        const month = Number(match[2]);
        if (month < 1 || month > 12) continue;
        out.push({ month: `${match[3]}-${match[2]}`, pct });
    }
    return out;
};

const sgsUrl = (code, sinceYear) => {
    const base = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados`;
    if (sinceYear) return `${base}?formato=json&dataInicial=01/01/${sinceYear}`;
    return `${base}/ultimos/${RECENT_MONTHS}?formato=json`;
};

/** Baixa uma série mensal. `sinceYear` pede o histórico desde janeiro desse ano. */
export const fetchMonthlySeries = async (series, { sinceYear } = {}) => {
    const code = MONTHLY_SERIES[series];
    if (!code) throw new Error(`Série mensal desconhecida: ${series}`);
    const res = await trackSource('bcb.series', () => axios.get(sgsUrl(code, sinceYear), {
        httpsAgent: bcbAgent,
        timeout: REQUEST_TIMEOUT_MS,
        headers: { Accept: 'application/json' },
    }), { isEmpty: (r) => parseSgsMonthly(r?.data).length === 0 });
    return parseSgsMonthly(res?.data);
};

const monthToDate = (month) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1));
};

const buildUpserts = (series, rows) => rows.map(({ month, pct }) => ({
    updateOne: {
        filter: { series, date: monthToDate(month) },
        update: { $set: { value: pct } },
        upsert: true,
    },
}));

/**
 * Sincroniza IPCA e IGP-M. Idempotente (upsert por série + mês).
 * Falha de uma série não impede a outra; o resultado diz qual falhou.
 *
 * @param {{ sinceYear?: number, dryRun?: boolean }} opts
 */
export const syncMonthlyIndexes = async ({ sinceYear, dryRun = false } = {}) => {
    const written = {};
    const errors = [];
    for (const series of Object.keys(MONTHLY_SERIES)) {
        try {
            const rows = await fetchMonthlySeries(series, { sinceYear });
            if (rows.length === 0) throw new Error('fonte sem dado utilizável');
            if (!dryRun) await EconomicIndex.bulkWrite(buildUpserts(series, rows), { ordered: false });
            written[series] = { months: rows.length, first: rows[0].month, last: rows[rows.length - 1].month };
        } catch (error) {
            errors.push(`${series}: ${error.message}`);
            logger.warn(`⚠️ [ÍndicesMensais] ${series} não sincronizado: ${error.message}`);
        }
    }
    if (errors.length > 0) return { success: false, error: errors.join('; '), written, dryRun };
    return { success: true, written, dryRun };
};

/**
 * Lê as séries pedidas desde `sinceMonth` ('YYYY-MM') como Map mês → variação %.
 * Série sem linha alguma volta como Map vazio (a valorização marca defasado).
 */
export const loadMonthlyIndexes = async (seriesList, sinceMonth) => {
    const wanted = [...new Set(seriesList)].filter((s) => MONTHLY_SERIES[s]);
    const out = Object.fromEntries(wanted.map((s) => [s, new Map()]));
    if (wanted.length === 0) return out;
    const rows = await EconomicIndex.find({ series: { $in: wanted }, date: { $gte: monthToDate(sinceMonth) } })
        .select('series date value')
        .lean();
    for (const row of rows) {
        out[row.series].set(new Date(row.date).toISOString().slice(0, 7), Number(row.value));
    }
    return out;
};
