import { generateQrForStatement, getQrById, listQrRecords, regenerateQr } from '../services/qrService.js';
import { ApiError } from '../utils/apiError.js';

export async function generateQrController(req, res, next) {
  try {
    const qr = await generateQrForStatement(req.body, req.admin);
    return res.status(201).json({
      message: 'QR verification code generated successfully.',
      qr,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getQrByIdController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid QR ID.');
    const qr = await getQrById(id);
    return res.json({ qr });
  } catch (err) {
    return next(err);
  }
}

export async function listQrController(req, res, next) {
  try {
    const data = await listQrRecords(req.query);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

export async function regenerateQrController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid QR ID.');
    const qr = await regenerateQr(id, req.admin);
    return res.json({ message: 'QR verification reference regenerated.', qr });
  } catch (err) {
    return next(err);
  }
}
