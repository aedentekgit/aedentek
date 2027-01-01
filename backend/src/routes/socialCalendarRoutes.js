import express from 'express';
import { checkPage } from '../middleware/rbac.js';
import {
  listSocialPosts,
  createSocialPost,
  updateSocialPost,
  addSocialRemark,
  approveSocialPost,
  bulkApproveSocialPosts,
  publishSocialPostNow,
  deleteSocialPost
} from '../controllers/socialCalendarController.js';
import {
  getPlatformSettingsByQuery,
  savePlatformSettingsByBody,
  testPlatformSettingsByBody
} from '../controllers/socialApiConfigController.js';
import { SOCIAL_API_PLATFORMS } from '../models/ClientSocialConfig.js';

const router = express.Router();

// Platform-specific API settings routes (`/api/social-posts/:platform-settings` & `/api/social-calendar/:platform-settings`)
for (const platform of SOCIAL_API_PLATFORMS) {
  const slug = `/${platform}-settings`;
  router.get(slug, checkPage('/social-calendar', 'view'), getPlatformSettingsByQuery(platform));
  router.put(slug, checkPage('/social-calendar', 'edit'), savePlatformSettingsByBody(platform));
  router.post(`${slug}/test`, checkPage('/social-calendar', 'edit'), testPlatformSettingsByBody(platform));
}

router.get('/', checkPage('/social-calendar', 'view'), listSocialPosts);
router.post('/', checkPage('/social-calendar', 'edit'), createSocialPost);
router.post('/bulk-approve', checkPage('/social-calendar', 'edit'), bulkApproveSocialPosts);
router.put('/:id', checkPage('/social-calendar', 'edit'), updateSocialPost);
router.post('/:id/remarks', checkPage('/social-calendar', 'view'), addSocialRemark);
router.post('/:id/approve', checkPage('/social-calendar', 'edit'), approveSocialPost);
router.post('/:id/publish', checkPage('/social-calendar', 'edit'), publishSocialPostNow);
router.delete('/:id', checkPage('/social-calendar', 'delete'), deleteSocialPost);

export default router;
