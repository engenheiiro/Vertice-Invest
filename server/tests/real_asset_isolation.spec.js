/**
 * Trava do desenho do Patrimônio real: bem físico NÃO é posição de carteira.
 *
 * O bem mora em coleção própria justamente para não entrar em TWRR, Sharpe,
 * beta, alocação, rebalanceamento, metas, snapshot diário, IR nem no sync de
 * cotações. Este teste falha se algum módulo de produção além dos donos
 * declarados passar a ler `RealAsset` — quem precisar dele fora daqui tem de
 * decidir isso de novo e mexer nesta lista, sabendo o que está misturando.
 */
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROD_DIRS = ['config', 'controllers', 'middleware', 'models', 'routes', 'schemas', 'services', 'utils', 'scripts'];

const ALLOWED = new Set([
    'models/RealAsset.js',
    'schemas/realAssetSchemas.js', // enums do modelo
    'services/realAssetService.js', // CRUD e Patrimônio Total
    'controllers/authController.js', // LGPD: exportação e exclusão de conta
]);

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
});

describe('isolamento do Patrimônio real', () => {
    it('só os donos declarados importam o modelo RealAsset', () => {
        const importers = PROD_DIRS
            .flatMap((dir) => walk(path.join(ROOT, dir)))
            .filter((file) => /from\s+['"][./]*(?:\.\.\/)*models\/RealAsset\.js['"]|from\s+['"]\.\/RealAsset\.js['"]/
                .test(fs.readFileSync(file, 'utf8')))
            .map((file) => path.relative(ROOT, file).split(path.sep).join('/'));
        const intruders = importers.filter((file) => !ALLOWED.has(file));
        expect(intruders).toEqual([]);
        expect(importers).toEqual(expect.arrayContaining(['services/realAssetService.js', 'controllers/authController.js']));
    });

    it('a valorização do bem não é chamada por nenhum caminho de carteira', () => {
        const users = PROD_DIRS
            .flatMap((dir) => walk(path.join(ROOT, dir)))
            .filter((file) => fs.readFileSync(file, 'utf8').includes('realAssetValuation.js'))
            .map((file) => path.relative(ROOT, file).split(path.sep).join('/'));
        expect(users).toEqual(['services/realAssetService.js']);
    });
});
