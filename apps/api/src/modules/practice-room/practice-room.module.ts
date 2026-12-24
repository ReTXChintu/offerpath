import { Module } from '@nestjs/common';

import { RateLimitGuard } from '../../common/http/rate-limit.guard.js';
import { CvService } from '../interview-prep/application/cv.service.js';
import { InterviewPrepModule } from '../interview-prep/interview-prep.module.js';

import { PracticeRoomService } from './application/practice-room.service.js';
import { RoomSignalGateway } from './application/room-signal.gateway.js';
import { PracticeRoomGuestController } from './http/practice-room-guest.controller.js';
import { PracticeRoomController } from './http/practice-room.controller.js';

/**
 * Practice rooms (docs/practice-room.md): the user and a friend practise an
 * interview over WebRTC in a room of Offerpath's own, the friend by link
 * without an account. Signalling has its own small WebSocket gateway next to
 * the device hub. Live hints are allowed here only.
 */
@Module({
  imports: [InterviewPrepModule],
  controllers: [PracticeRoomController, PracticeRoomGuestController],
  providers: [PracticeRoomService, RoomSignalGateway, CvService, RateLimitGuard],
})
export class PracticeRoomModule {}
