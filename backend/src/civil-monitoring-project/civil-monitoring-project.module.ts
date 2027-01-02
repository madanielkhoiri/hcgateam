import { Module } from '@nestjs/common';
import { CivilMonitoringProjectController } from './civil-monitoring-project.controller';
import { CivilMonitoringProjectService } from './civil-monitoring-project.service';
import { CivilMonitoringProjectFileService } from './civil-monitoring-project-file.service';

@Module({ controllers: [CivilMonitoringProjectController], providers: [CivilMonitoringProjectService, CivilMonitoringProjectFileService] })
export class CivilMonitoringProjectModule {}
