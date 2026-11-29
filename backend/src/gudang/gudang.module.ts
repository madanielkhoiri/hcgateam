// ==================================================
// FILE: backend/src/gudang/gudang.module.ts
// ==================================================

import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { GudangController } from './gudang.controller';
import { GudangService } from './gudang.service';
import { GudangAksesService } from './gudang-akses.service';
import { ToolBorrowingService } from './tool-borrowing.service';
import { ToolBorrowingNotifService } from './tool-borrowing-notif.service';
import { WhatsappModule } from '../whatsapp/whatsapp.module';

@Module({
  imports: [InventoryModule, WhatsappModule],
  controllers: [GudangController],
  providers: [GudangService, GudangAksesService, ToolBorrowingService, ToolBorrowingNotifService],
})
export class GudangModule {}
