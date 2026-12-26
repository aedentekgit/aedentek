import express from 'express';
import { checkPage } from '../middleware/rbac.js';
import {
  getBootstrap,
  listMembers,
  createChannel,
  openDirectMessage,
  updateChannel,
  deleteChannel,
  listMessages,
  sendMessage,
  editMessage,
  deleteMessage,
  toggleReaction,
  markChannelRead
} from '../controllers/teamChatController.js';

const router = express.Router();

router.get('/bootstrap', checkPage('/team-chat', 'view'), getBootstrap);
router.get('/members', checkPage('/team-chat', 'view'), listMembers);
router.post('/channels', checkPage('/team-chat', 'edit'), createChannel);
router.patch('/channels/:id', checkPage('/team-chat', 'edit'), updateChannel);
router.delete('/channels/:id', checkPage('/team-chat', 'view'), deleteChannel);
router.post('/dm', checkPage('/team-chat', 'edit'), openDirectMessage);
router.get('/channels/:id/messages', checkPage('/team-chat', 'view'), listMessages);
router.post('/channels/:id/messages', checkPage('/team-chat', 'edit'), sendMessage);
router.post('/channels/:id/read', checkPage('/team-chat', 'view'), markChannelRead);
router.patch('/messages/:msgId', checkPage('/team-chat', 'edit'), editMessage);
router.delete('/messages/:msgId', checkPage('/team-chat', 'view'), deleteMessage);
router.post('/messages/:msgId/react', checkPage('/team-chat', 'edit'), toggleReaction);

export default router;
