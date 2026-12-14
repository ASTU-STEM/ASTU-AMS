import { Request, Response } from 'express';
import { ManageTechnicalOps } from '../../application/use-cases/ManageTechnicalOps';

const manageTechnicalOpsUseCase = new ManageTechnicalOps();

export class TechnicalOpsController {
  async getTelemetry(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getSystemTelemetry();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getLiveTelemetry(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getLiveTelemetry();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getSecurityGovernance(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getSecurityGovernance();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async updateSecurityGovernance(req: Request, res: Response) {
    try {
      const { mfa, exportAudit, keyRot } = req.body;
      const data = await manageTechnicalOpsUseCase.updateSecurityGovernance({ mfa, exportAudit, keyRot });
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getSecurityStatus(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getDdosAndSecurityStatus();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getLoadBalancer(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getLoadBalancerStatus();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getApiGateway(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getApiGatewayStats();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async getDatabaseDiagnostics(req: Request, res: Response) {
    try {
      const data = await manageTechnicalOpsUseCase.getDatabaseDiagnostics();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async executeAction(req: Request, res: Response) {
    try {
      const { action, payload } = req.body;
      if (!action) {
        return res.status(400).json({ success: false, message: 'Action name is required' });
      }
      const superAdminOnlyActions = new Set([
        'GENERATE_API_KEY',
        'TRIGGER_DB_BACKUP',
        'TOGGLE_DDOS_MODE',
        'RELOAD_FIREWALL_RULES',
      ]);
      const userRole = String((req as any).user?.role || '');
      if (superAdminOnlyActions.has(String(action)) && userRole !== 'SUPER_ADMIN') {
        return res.status(403).json({
          success: false,
          message: `Action '${action}' requires SUPER_ADMIN privileges.`,
        });
      }
      const data = await manageTechnicalOpsUseCase.executeSystemAction(action, payload);
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
}
