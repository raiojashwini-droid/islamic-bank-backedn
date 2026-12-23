import {
  getSettingsBundle,
  resetLogoSetting,
  updateLogoSetting,
  updateSettingsBundle,
} from '../services/settingsService.js';

export async function getSettingsController(req, res, next) {
  try {
    const bundle = await getSettingsBundle(req.admin.id);
    return res.json(bundle);
  } catch (err) {
    return next(err);
  }
}

export async function updateSettingsController(req, res, next) {
  try {
    const result = await updateSettingsBundle(req.admin.id, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function uploadLogoController(req, res, next) {
  try {
    const result = await updateLogoSetting(req.admin, req.file);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function resetLogoController(req, res, next) {
  try {
    const result = await resetLogoSetting(req.admin);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
