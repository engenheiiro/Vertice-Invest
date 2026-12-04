import express from 'express';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { walletWriteLimiter } from '../middleware/rateLimiters.js';
import validate from '../middleware/validateResource.js';
import {
    getRealAssets,
    postRealAsset,
    postValuation,
    putRealAsset,
    removeRealAsset,
} from '../controllers/realAssetController.js';
import {
    addValuationSchema,
    createRealAssetSchema,
    realAssetIdSchema,
    updateRealAssetSchema,
} from '../schemas/realAssetSchemas.js';

/**
 * Patrimônio real — disponível a todos os planos. Bens são do USUÁRIO, não da
 * carteira: sem `resolveWallet`. O limiter de escrita é por usuário, por isso
 * roda depois do `authenticateToken` (o `apiLimiter` global já veio antes).
 */
const router = express.Router();
router.use(authenticateToken);

router.get('/', getRealAssets);
router.post('/', walletWriteLimiter, validate(createRealAssetSchema), postRealAsset);
router.put('/:id', walletWriteLimiter, validate(updateRealAssetSchema), putRealAsset);
router.delete('/:id', walletWriteLimiter, validate(realAssetIdSchema), removeRealAsset);
router.post('/:id/valuations', walletWriteLimiter, validate(addValuationSchema), postValuation);

export default router;
