import { Router } from 'express';
import {
  searchProducts,
  autocomplete,
  getTrending,
  getFrequentlyBoughtTogether,
} from '../controllers/search.controller.js';

const router = Router();

// vd: /api/search?q=laptop&brand=Dell&ram=16GB&page=1
router.get('/', searchProducts);
router.get('/autocomplete', autocomplete);
router.get('/trending', getTrending);
router.get('/recommendations/:productId', getFrequentlyBoughtTogether);

export default router;
