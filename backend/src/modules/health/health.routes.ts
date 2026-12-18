import { Router } from 'express';
import { getHealth } from './health.controller.js';

const router = Router();

router.get('/', (req, res, next) => {
  void getHealth(req, res).catch(next);
});

export const healthRouter = router;
