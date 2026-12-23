import { env } from '../config/env.js';
import { changeAdminPassword, loginAdmin, logoutAdmin } from '../services/authService.js';

export function demoCredentialsController(_req, res) {
  const allowed =
    env.ENABLE_DEMO_LOGIN &&
    env.NODE_ENV !== 'production' &&
    Boolean(env.DEMO_CLIENT_EMAIL) &&
    Boolean(env.DEMO_CLIENT_PASSWORD);

  if (!allowed) {
    return res.json({ enabled: false });
  }

  return res.json({
    enabled: true,
    email: env.DEMO_CLIENT_EMAIL,
    username: env.DEMO_CLIENT_USERNAME,
    password: env.DEMO_CLIENT_PASSWORD,
    notice: 'Demo evaluation credentials for staging/preview access only (separate from the main administrator account).',
  });
}

export async function loginController(req, res, next) {
  try {
    const result = await loginAdmin(req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function logoutController(req, res, next) {
  try {
    const result = await logoutAdmin(req.admin);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export function meController(req, res) {
  return res.json({ admin: req.admin });
}

export async function changePasswordController(req, res, next) {
  try {
    const result = await changeAdminPassword(req.admin.id, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
