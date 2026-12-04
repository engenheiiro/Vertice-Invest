import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/economicIndexMonthlyService.js', () => ({ syncMonthlyIndexes: vi.fn() }));
const { parseArgs } = await import('../scripts/backfillMonthlyIndexes.js');

describe('backfillMonthlyIndexes — argumentos', () => {
    it('sem --apply é dry-run (o .env local aponta para produção)', () => {
        expect(parseArgs([])).toEqual({ sinceYear: 2000, dryRun: true });
        expect(parseArgs(['--since=2015'])).toEqual({ sinceYear: 2015, dryRun: true });
    });

    it('--apply grava; --dry-run explícito vence', () => {
        expect(parseArgs(['--apply'])).toEqual({ sinceYear: 2000, dryRun: false });
        expect(parseArgs(['--apply', '--dry-run'])).toEqual({ sinceYear: 2000, dryRun: true });
    });

    it('ano fora da faixa é recusado', () => {
        expect(() => parseArgs(['--since=abc'])).toThrow('--since');
        expect(() => parseArgs(['--since=1980'])).toThrow('--since');
    });
});
