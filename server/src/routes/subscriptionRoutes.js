const router = require('express').Router();
const c = require('../controllers/subscriptionController');
const { validateObjectId } = require('../middleware/errorHandler');

router.get('/summary', c.summary); // must be declared before '/:id'
router.route('/').get(c.list).post(c.create);
router.route('/:id').all(validateObjectId).get(c.getOne).patch(c.update).delete(c.remove);
router.post('/:id/renew', validateObjectId, c.renew);

module.exports = router;
