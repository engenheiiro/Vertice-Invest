/**
 * Importar dateUtils num teste não pode ir à BrasilAPI.
 *
 * Defeito (03/12/2026): o import disparava holidayService.sync() em todo arquivo de teste que puxava dateUtils,
 * mesmo por tabela. A resposta de rede que chegava depois do fim do arquivo virava "Closing rpc while
 * onUserConsoleLog was pending" e reprovava o portão com todos os testes verdes.
 */
import { describe, it, expect, vi } from 'vitest';

const sync = vi.fn(async () => true);
vi.mock('../services/holidayService.js', () => ({ holidayService: { sync, isHoliday: () => false } }));

describe('dateUtils no import', () => {
    it('não dispara a sincronização de feriados durante os testes', async () => {
        await import('../utils/dateUtils.js');
        expect(sync).not.toHaveBeenCalled();
    });
});
