/**
 * Carga do histórico de IPCA e IGP-M mensais (BCB/SGS) em `EconomicIndex`.
 * Idempotente: upsert por série + mês; rodar de novo só reescreve o mesmo valor.
 *
 * Uso (a raiz do .env aponta para PRODUÇÃO — `--apply` só com aprovação do dono):
 *   npm run backfill:monthly-indexes                         # dry-run: baixa e mostra, não grava
 *   npm run backfill:monthly-indexes -- --since=2000         # dry-run desde 2000
 *   npm run backfill:monthly-indexes -- --since=2000 --apply # grava
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { MONGO_CONNECT_OPTIONS } from '../config/db.js';
import { syncMonthlyIndexes } from '../services/economicIndexMonthlyService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_SINCE_YEAR = 2000;

export const parseArgs = (argv) => {
    const sinceArg = argv.find((a) => a.startsWith('--since='));
    const sinceYear = sinceArg ? Number(sinceArg.split('=')[1]) : DEFAULT_SINCE_YEAR;
    if (!Number.isInteger(sinceYear) || sinceYear < 1995 || sinceYear > 2100) {
        throw new Error('--since precisa ser um ano entre 1995 e 2100.');
    }
    // Sem --apply é sempre dry-run; --dry-run explícito vence --apply.
    return { sinceYear, dryRun: !argv.includes('--apply') || argv.includes('--dry-run') };
};

const run = async () => {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts.dryRun) {
        if (!process.env.MONGO_URI) throw new Error('MONGO_URI não definida.');
        await mongoose.connect(process.env.MONGO_URI, MONGO_CONNECT_OPTIONS);
    }
    const result = await syncMonthlyIndexes(opts);
    console.log(`${opts.dryRun ? 'DRY-RUN (nada gravado)' : 'APPLY'} desde ${opts.sinceYear}:`);
    for (const [series, info] of Object.entries(result.written)) {
        console.log(`  ${series}: ${info.months} meses (${info.first} → ${info.last})`);
    }
    if (!result.success) console.error(`Falhas: ${result.error}`);
    if (!opts.dryRun) await mongoose.disconnect();
    process.exitCode = result.success ? 0 : 1;
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    run().catch(async (error) => {
        console.error(`Falha na carga: ${error.message}`);
        await mongoose.disconnect().catch(() => {});
        process.exit(1);
    });
}
