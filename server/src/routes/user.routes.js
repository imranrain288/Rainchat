import express from 'express';
import {
	getUsersForSidebar,
	getUserProfile,
	toggleConversationPin,
	removeConversationFromList,
	setUserBlocked,
	createGroup,
	getEncryptionPublicKey,
	registerEncryptionPublicKey,
	resetEncryptionPublicKey,
	getContacts,
	addContact,
	removeContact,
	streamBackgroundPresence,
	getPendingBackgroundCall,
	declineBackgroundCall,
} from '../controllers/user.controller.js';
import { protectRoute } from '../middleware/auth.middleware.js';

const router = express.Router();

router.get('/', protectRoute, getUsersForSidebar);
router.get('/presence/stream', protectRoute, streamBackgroundPresence);
router.get('/presence/pending-call', protectRoute, getPendingBackgroundCall);
router.post('/presence/decline-call', protectRoute, declineBackgroundCall);
router.get('/contacts', protectRoute, getContacts);
router.post('/contacts', protectRoute, addContact);
router.delete('/contacts/:contactId', protectRoute, removeContact);
router.post('/groups', protectRoute, createGroup);
router.get('/encryption-key', protectRoute, getEncryptionPublicKey);
router.post('/encryption-key/reset', protectRoute, resetEncryptionPublicKey);
router.put('/encryption-key', protectRoute, registerEncryptionPublicKey);
router.put('/:id/conversation/pin', protectRoute, toggleConversationPin);
router.delete('/:id/conversation', protectRoute, removeConversationFromList);
router.put('/:id/block', protectRoute, setUserBlocked);
router.get('/:id', protectRoute, getUserProfile);

export default router;
