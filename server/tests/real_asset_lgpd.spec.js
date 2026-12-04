/**
 * LGPD do Patrimônio real: o bem físico sai na exportação de dados do titular e
 * é apagado na exclusão da conta. Coleção nova esquecida nesses dois pontos é o
 * defeito clássico — o dado fica no banco depois de "excluir a conta".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-lgpd';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-lgpd';

const USER_ID = '507f1f77bcf86cd799439011';

const collection = () => ({
    find: vi.fn(() => ({ lean: async () => [] })),
    deleteMany: vi.fn(async () => ({})),
    updateMany: vi.fn(async () => ({})),
});

const models = {};
for (const name of ['Wallet', 'RefreshToken', 'UserAsset', 'AssetTransaction', 'WalletSnapshot', 'UsageLog',
    'InvestmentGoal', 'GoalContribution', 'QuizAttempt', 'UserProgress', 'Transaction', 'Notification',
    'GoalJourney', 'ImportBatch', 'SupportTicket', 'RealAsset']) {
    models[name] = collection();
    vi.doMock(`../models/${name}.js`, () => ({ default: models[name] }));
}

vi.mock('../models/User.js', () => ({
    default: { findById: vi.fn(), deleteOne: vi.fn(async () => ({})) },
}));
vi.mock('../models/AuditLog.js', () => ({ default: { create: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({})) } }));
vi.mock('bcryptjs', () => ({ default: { compare: vi.fn(async () => true) } }));
vi.mock('../utils/dbTransaction.js', () => ({ runTransaction: async (fn) => fn('sess'), txError: (e) => e }));
vi.mock('../services/supportService.js', () => ({ anonymizeUserTickets: vi.fn(async () => 0) }));
vi.mock('../services/emailService.js', () => ({ sendResetPasswordEmail: vi.fn() }));
vi.mock('../config/logger.js', () => ({ default: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
vi.mock('../utils/userCache.js', () => ({ invalidateUser: vi.fn() }));

const User = (await import('../models/User.js')).default;
const { exportData, deleteAccount } = await import('../controllers/authController.js');

const mockRes = () => {
    const res = { statusCode: 200, body: null };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    res.setHeader = vi.fn();
    res.cookie = vi.fn(() => res);
    res.clearCookie = vi.fn(() => res);
    return res;
};

beforeEach(() => vi.clearAllMocks());

describe('Patrimônio real e LGPD', () => {
    it('a exportação de dados inclui os bens do titular, e só dele', async () => {
        const house = { _id: 'r1', user: USER_ID, kind: 'IMOVEL', name: 'Casa' };
        models.RealAsset.find.mockReturnValueOnce({ lean: async () => [house] });
        User.findById.mockReturnValueOnce({ lean: async () => ({ _id: USER_ID, email: 'a@b.com' }) });
        const res = mockRes();
        const next = vi.fn();
        await exportData({ user: { id: USER_ID }, ip: '127.0.0.1' }, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(models.RealAsset.find).toHaveBeenCalledWith({ user: USER_ID });
        expect(res.body.realAssets).toEqual([house]);
    });

    it('excluir a conta apaga os bens dentro da mesma transação', async () => {
        User.findById.mockReturnValueOnce({ select: async () => ({ _id: USER_ID, email: 'a@b.com', password: 'h' }) });
        const res = mockRes();
        const next = vi.fn();
        await deleteAccount({ user: { id: USER_ID }, body: { password: 'x' }, ip: '127.0.0.1' }, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(200);
        expect(models.RealAsset.deleteMany).toHaveBeenCalledWith({ user: USER_ID }, { session: 'sess' });
    });
});
