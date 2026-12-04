/**
 * Handlers finos de `/api/real-assets`: identidade da sessão → serviço → JSON.
 * Erro de regra (`RealAssetError`) vira o status dele; o resto vai ao handler
 * global. O nome do bem nunca vai a log (dado pessoal).
 */
import {
    RealAssetError,
    addManualValuation,
    createRealAsset,
    deleteRealAsset,
    getOverview,
    updateRealAsset,
} from '../services/realAssetService.js';

const handle = (fn) => async (req, res, next) => {
    try {
        await fn(req, res);
    } catch (error) {
        if (error instanceof RealAssetError) return res.status(error.statusCode).json({ message: error.message });
        return next(error);
    }
};

export const getRealAssets = handle(async (req, res) => {
    res.json(await getOverview(req.user.id));
});

export const postRealAsset = handle(async (req, res) => {
    res.status(201).json(await createRealAsset(req.user.id, req.body));
});

export const putRealAsset = handle(async (req, res) => {
    res.json(await updateRealAsset(req.user.id, req.params.id, req.body));
});

export const postValuation = handle(async (req, res) => {
    res.json(await addManualValuation(req.user.id, req.params.id, req.body));
});

export const removeRealAsset = handle(async (req, res) => {
    await deleteRealAsset(req.user.id, req.params.id);
    res.status(204).end();
});
