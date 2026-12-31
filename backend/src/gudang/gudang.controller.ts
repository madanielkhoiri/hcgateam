// ==================================================
// FILE: backend/src/gudang/gudang.controller.ts
// FUNGSI: Endpoint alur self-order "Ambil Barang" — sengaja TIDAK lewat
// prefix /inventory-area (yang di-gate accessKey GA_INVENTORY di
// routeAccessMap) supaya akun role GUDANG yang tidak punya accessKey
// admin tetap bisa pakai. Cukup butuh JWT valid; pembatasan peran
// sungguhan terjadi di GudangAksesService.wajibGudang().
// ==================================================

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GudangService } from './gudang.service';
import { ToolBorrowingService } from './tool-borrowing.service';
import { ToolBorrowingNotifService } from './tool-borrowing-notif.service';

const gudangPhotoDirectory = join(process.cwd(), 'uploads', 'gudang-checkout');

if (!existsSync(gudangPhotoDirectory)) {
  mkdirSync(gudangPhotoDirectory, { recursive: true });
}

const gudangPhotoUpload = FileInterceptor('photo', {
  storage: diskStorage({
    destination: gudangPhotoDirectory,
    filename: (_request, file, callback) => {
      const extension = extname(file.originalname).toLowerCase();

      callback(null, `${Date.now()}-${randomUUID()}${extension}`);
    },
  }),
  fileFilter: (_request, file, callback) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowedTypes.includes(file.mimetype)) {
      callback(
        new BadRequestException('Foto hanya boleh JPG, PNG, atau WEBP'),
        false,
      );
      return;
    }

    callback(null, true);
  },
});

@Controller('gudang')
export class GudangController {
  constructor(
    private readonly service: GudangService,
    private readonly tools: ToolBorrowingService,
    private readonly toolNotif: ToolBorrowingNotifService,
  ) {}

  @Get('tool-borrowing/employees')
  @UseGuards(JwtAuthGuard)
  toolEmployees(@Req() req: any) {
    return this.tools.listEmployees(req.user);
  }

  @Post('tool-borrowing/employees')
  @UseGuards(JwtAuthGuard)
  createToolEmployee(@Req() req: any, @Body() body: { nrp?: string; name?: string }) {
    return this.tools.createEmployee(req.user, body);
  }

  @Patch('tool-borrowing/employees/:id')
  @UseGuards(JwtAuthGuard)
  updateToolEmployee(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { name?: string; isActive?: boolean },
  ) {
    return this.tools.updateEmployee(req.user, id, body);
  }

  @Delete('tool-borrowing/employees/:id')
  @UseGuards(JwtAuthGuard)
  deleteToolEmployee(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tools.deleteEmployee(req.user, id);
  }

  @Post('tool-borrowing/employees/:id/account')
  @UseGuards(JwtAuthGuard)
  createToolEmployeeAccount(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tools.createEmployeeAccount(req.user, id);
  }

  /** Alat yang sedang dipinjam Helper GA yang login (menu Pengembalian). */
  @Get('tool-borrowing/my-loans')
  @UseGuards(JwtAuthGuard)
  myToolLoans(@Req() req: any) {
    return this.tools.myLoans(req.user);
  }

  /** Pengaturan grup WA notifikasi keterlambatan (Admin). */
  @Get('tool-borrowing/notif-wa')
  @UseGuards(JwtAuthGuard)
  toolNotifSetting(@Req() req: any) {
    return this.toolNotif.pengaturan(req.user);
  }

  @Patch('tool-borrowing/notif-wa')
  @UseGuards(JwtAuthGuard)
  saveToolNotifSetting(@Req() req: any, @Body() body: { id?: string; nama?: string }) {
    return this.toolNotif.simpanGrup(req.user, body);
  }

  @Get('tool-borrowing/notif-wa/groups')
  @UseGuards(JwtAuthGuard)
  toolNotifGroups(@Req() req: any) {
    return this.toolNotif.daftarGrup(req.user);
  }

  @Post('tool-borrowing/notif-wa/test')
  @UseGuards(JwtAuthGuard)
  toolNotifTest(@Req() req: any) {
    return this.toolNotif.kirimTes(req.user);
  }

  @Get('tool-borrowing/employees/lookup')
  @UseGuards(JwtAuthGuard)
  lookupToolEmployee(@Req() req: any, @Query('nrp') nrp: string) {
    return this.tools.lookupEmployee(req.user, nrp);
  }

  @Get('tool-borrowing/inspection-templates')
  @UseGuards(JwtAuthGuard)
  toolInspectionTemplates(@Req() req: any) {
    return this.tools.inspectionTemplates(req.user);
  }

  @Get('tool-borrowing/employees/:id/qr')
  @UseGuards(JwtAuthGuard)
  @Header('Content-Type', 'image/svg+xml')
  employeeQr(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tools.employeeQrSvg(req.user, id);
  }

  @Get('tool-borrowing/tools')
  @UseGuards(JwtAuthGuard)
  toolList(@Req() req: any, @Query('owner') owner?: string) {
    return this.tools.listTools(req.user, owner);
  }

  @Post('tool-borrowing/tools')
  @UseGuards(JwtAuthGuard)
  createTool(
    @Req() req: any,
    @Body() body: { owner?: string; code?: string; name?: string; inspectionType?: string },
  ) {
    return this.tools.createTool(req.user, body);
  }

  @Patch('tool-borrowing/tools/:id')
  @UseGuards(JwtAuthGuard)
  updateTool(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { owner?: string; code?: string; name?: string; inspectionType?: string | null; status?: string },
  ) {
    return this.tools.updateTool(req.user, id, body);
  }

  @Delete('tool-borrowing/tools/:id')
  @UseGuards(JwtAuthGuard)
  deleteTool(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tools.deleteTool(req.user, id);
  }

  @Post('tool-borrowing/tools/:id/borrow')
  @UseGuards(JwtAuthGuard)
  borrowTool(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { qrData?: string; nrp?: string; inspection?: { location?: string; items?: Array<{ condition?: string; hazardCode?: string; note?: string }>; notes?: string } },
  ) {
    return this.tools.borrow(req.user, id, body);
  }

  @Post('tool-borrowing/tools/:id/return')
  @UseGuards(JwtAuthGuard)
  returnTool(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { qrData?: string; nrp?: string; condition?: string; note?: string },
  ) {
    return this.tools.returnTool(req.user, id, body);
  }

  @Get('tool-borrowing/history')
  @UseGuards(JwtAuthGuard)
  toolHistory(@Req() req: any) {
    return this.tools.history(req.user);
  }

  @Patch('tool-borrowing/history/:id')
  @UseGuards(JwtAuthGuard)
  updateToolHistory(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { borrowedAt?: string; returnedAt?: string | null; returnCondition?: string | null; returnNote?: string | null },
  ) {
    return this.tools.updateHistory(req.user, id, body);
  }

  @Delete('tool-borrowing/history/:id')
  @UseGuards(JwtAuthGuard)
  deleteToolHistory(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tools.deleteHistory(req.user, id);
  }

  @Get('barang')
  @UseGuards(JwtAuthGuard)
  daftarBarang(@Query('scope') scope: string, @Req() req: any) {
    return this.service.daftarBarang(req.user, scope);
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(gudangPhotoUpload)
  checkout(
    @Body()
    body: {
      scope?: string;
      taker?: string;
      department?: string;
      note?: string;
      items?: string;
    },
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!body.scope) {
      throw new BadRequestException('Lingkup gudang wajib dipilih');
    }

    let items: { itemId: number; quantity: number }[];

    try {
      items = JSON.parse(body.items ?? '[]');
    } catch {
      throw new BadRequestException('Format daftar barang tidak valid');
    }

    return this.service.checkout(
      req.user,
      body.scope,
      {
        taker: body.taker ?? '',
        department: body.department ?? '',
        note: body.note,
        items,
      },
      file?.filename,
    );
  }
}
