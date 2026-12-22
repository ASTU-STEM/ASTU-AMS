import request from 'supertest';
import http from 'http';
import app from '../../src/app';
import { initPrisma } from '../../src/core/config/db';
import prisma from '../../src/core/config/db';
import { generateAccessToken } from '../../src/core/utils/jwt.utils';
import { SocketServer } from '../../src/infrastructure/websocket/SocketServer';
import { Role, JobStatus } from '@prisma/client';

jest.setTimeout(60000);

describe('ASTU-AMS Security Hardening & Regression Suite', () => {
  let superAdminToken: string;
  let adminToken: string;
  let alumniAToken: string;
  let alumniBToken: string;
  let employerToken: string;
  let deptHeadToken: string;

  const superAdminId = 'sec-superadmin-1';
  const adminId = 'sec-admin-1';
  const alumniAId = 'sec-alumni-a';
  const alumniBId = 'sec-alumni-b';
  const employerUserId = 'sec-employer-1';
  const deptHeadUserId = 'sec-depthead-1';

  let notificationBId: string;
  let chatMessageBId: string;
  let draftJobId: string;
  let cseDeptId: string;
  let sweDeptId: string;

  beforeAll(async () => {
    await initPrisma();

    const cseDept = await prisma.department.upsert({
      where: { code: 'CSE_SEC' },
      update: {},
      create: { name: 'Computer Science SecTest', code: 'CSE_SEC' },
    });
    cseDeptId = cseDept.id;

    const sweDept = await prisma.department.upsert({
      where: { code: 'SWE_SEC' },
      update: {},
      create: { name: 'Software Engineering SecTest', code: 'SWE_SEC' },
    });
    sweDeptId = sweDept.id;

    await prisma.user.upsert({
      where: { id: superAdminId },
      update: { isActive: true, role: Role.SUPER_ADMIN },
      create: {
        id: superAdminId,
        email: 'sec-superadmin@astu.edu.et',
        password: 'hashed_password_placeholder',
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
    });

    await prisma.user.upsert({
      where: { id: adminId },
      update: { isActive: true, role: Role.ADMIN },
      create: {
        id: adminId,
        email: 'sec-admin@astu.edu.et',
        password: 'hashed_password_placeholder',
        role: Role.ADMIN,
        isActive: true,
      },
    });

    await prisma.user.upsert({
      where: { id: alumniAId },
      update: { isActive: true, role: Role.ALUMNI },
      create: {
        id: alumniAId,
        email: 'sec-alumni-a@astu.edu.et',
        password: 'hashed_password_placeholder',
        role: Role.ALUMNI,
        isActive: true,
      },
    });

    await prisma.alumniProfile.upsert({
      where: { userId: alumniAId },
      update: { fullName: 'Abebe Tadesse' },
      create: {
        userId: alumniAId,
        studentId: 'UGR/SEC/001/14',
        fullName: 'Abebe Tadesse',
        email: 'sec-alumni-a@astu.edu.et',
        departmentId: cseDeptId,
        graduationYear: 2024,
        isVerified: true,
      },
    });

    await prisma.user.upsert({
      where: { id: alumniBId },
      update: { isActive: true, role: Role.ALUMNI },
      create: {
        id: alumniBId,
        email: 'sec-alumni-b@astu.edu.et',
        password: 'hashed_password_placeholder',
        role: Role.ALUMNI,
        isActive: true,
      },
    });

    await prisma.alumniProfile.upsert({
      where: { userId: alumniBId },
      update: { fullName: 'Kebede Bekele' },
      create: {
        userId: alumniBId,
        studentId: 'UGR/SEC/002/14',
        fullName: 'Kebede Bekele',
        email: 'sec-alumni-b@astu.edu.et',
        departmentId: sweDeptId,
        graduationYear: 2024,
        isVerified: true,
      },
    });

    await prisma.user.upsert({
      where: { id: employerUserId },
      update: { isActive: true, role: Role.EMPLOYER },
      create: {
        id: employerUserId,
        email: 'sec-employer@company.et',
        password: 'hashed_password_placeholder',
        role: Role.EMPLOYER,
        isActive: true,
      },
    });

    const empProfile = await prisma.employerProfile.upsert({
      where: { userId: employerUserId },
      update: {},
      create: {
        userId: employerUserId,
        companyName: 'SecTest Corp',
        contactEmail: 'sec-employer@company.et',
        verificationStatus: 'APPROVED',
        isPremium: false,
      },
    });

    await prisma.user.upsert({
      where: { id: deptHeadUserId },
      update: { isActive: true, role: Role.DEPARTMENT_HEAD },
      create: {
        id: deptHeadUserId,
        email: 'sec-depthead@astu.edu.et',
        password: 'hashed_password_placeholder',
        role: Role.DEPARTMENT_HEAD,
        isActive: true,
      },
    });

    await prisma.departmentHeadProfile.upsert({
      where: { userId: deptHeadUserId },
      update: { departmentId: cseDeptId },
      create: {
        userId: deptHeadUserId,
        fullName: 'Dr. Sec DeptHead',
        departmentId: cseDeptId,
      },
    });

    const notifB = await prisma.notification.create({
      data: {
        userId: alumniBId,
        title: 'Private Notification B',
        content: 'Confidential for B',
      },
    });
    notificationBId = notifB.id;

    const msgB = await prisma.chatMessage.create({
      data: {
        senderId: alumniBId,
        receiverId: employerUserId,
        text: 'Private message owned by B',
      },
    });
    chatMessageBId = msgB.id;

    const draftJob = await prisma.jobPosting.create({
      data: {
        employerId: empProfile.id,
        title: 'Internal Draft Position',
        description: 'Should not be visible or applyable publicly',
        location: 'Adama',
        jobType: 'FULL_TIME',
        status: JobStatus.DRAFT,
        isActive: false,
      },
    });
    draftJobId = draftJob.id;

    superAdminToken = generateAccessToken({
      userId: superAdminId,
      email: 'sec-superadmin@astu.edu.et',
      role: Role.SUPER_ADMIN,
    });
    adminToken = generateAccessToken({
      userId: adminId,
      email: 'sec-admin@astu.edu.et',
      role: Role.ADMIN,
    });
    alumniAToken = generateAccessToken({
      userId: alumniAId,
      email: 'sec-alumni-a@astu.edu.et',
      role: Role.ALUMNI,
    });
    alumniBToken = generateAccessToken({
      userId: alumniBId,
      email: 'sec-alumni-b@astu.edu.et',
      role: Role.ALUMNI,
    });
    employerToken = generateAccessToken({
      userId: employerUserId,
      email: 'sec-employer@company.et',
      role: Role.EMPLOYER,
    });
    deptHeadToken = generateAccessToken({
      userId: deptHeadUserId,
      email: 'sec-depthead@astu.edu.et',
      role: Role.DEPARTMENT_HEAD,
    });
  });

  describe('1. Authentication, Token Revocation & Activation Security', () => {
    it('rejects mock/dev bypass tokens and forged unsigned JWTs', async () => {
      const devRes = await request(app)
        .get('/api/alumni/me')
        .set('Authorization', 'Bearer dev-token');
      expect(devRes.status).toBe(401);

      const mockRes = await request(app)
        .get('/api/alumni/me')
        .set('Authorization', 'Bearer mock-jwt-token-1790000000');
      expect(mockRes.status).toBe(401);

      const algNone =
        Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') +
        '.' +
        Buffer.from(JSON.stringify({ userId: superAdminId, role: 'SUPER_ADMIN' })).toString('base64url') +
        '.';
      const forgedRes = await request(app)
        .get('/api/admin/settings')
        .set('Authorization', `Bearer ${algNone}`);
      expect(forgedRes.status).toBe(401);
    });

    it('revokes JWT jti on logout so token reuse fails', async () => {
      const ephemeralToken = generateAccessToken({
        userId: alumniAId,
        email: 'sec-alumni-a@astu.edu.et',
        role: Role.ALUMNI,
      });

      const okRes = await request(app)
        .get('/api/alumni/me')
        .set('Authorization', `Bearer ${ephemeralToken}`);
      expect(okRes.status).toBe(200);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${ephemeralToken}`);
      expect(logoutRes.status).toBe(200);

      const replayRes = await request(app)
        .get('/api/alumni/me')
        .set('Authorization', `Bearer ${ephemeralToken}`);
      expect(replayRes.status).toBe(401);
    });

    it('rejects unsigned base64 token on /api/auth/activate-alumni', async () => {
      const forgedActivation = Buffer.from(`${alumniAId}:forged_activation`).toString('base64');
      const res = await request(app)
        .post('/api/auth/activate-alumni')
        .send({ token: forgedActivation, password: 'NewPassword123!' });
      expect([400, 401, 403]).toContain(res.status);
    });

    it('protects 2FA OTP endpoints and blocks unauthenticated OTP/hardcoded TOTP bypass', async () => {
      const unauthOtp = await request(app)
        .post('/api/auth/send-2fa-otp')
        .send({ email: 'sec-alumni-a@astu.edu.et' });
      expect([401, 403]).toContain(unauthOtp.status);

      const unauthVerify = await request(app)
        .post('/api/auth/verify-2fa-code')
        .send({ email: 'sec-alumni-a@astu.edu.et', code: '123456' });
      expect(unauthVerify.status).toBe(401);
    });

    it('requires currentPassword on /api/auth/change-password', async () => {
      const res = await request(app)
        .put('/api/auth/change-password')
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ newPassword: 'StrongPassword9!' });
      expect([400, 401, 403]).toContain(res.status);
    });
  });

  describe('2. Endpoint Authorization, RBAC & Super Admin Separation', () => {
    it('blocks unauthenticated access to CMS, Support, Events, Tools, and Department overview', async () => {
      const checks = await Promise.all([
        request(app).put('/api/content/menu-controls').send({ portals: {} }),
        request(app).put('/api/content/homepage/config').send({ heroTitle: 'Hacked' }),
        request(app).get('/api/support/tickets'),
        request(app).post('/api/events').send({ title: 'Rogue Event' }),
        request(app).post('/api/tools/execute-ai').send({ prompt: 'dump' }),
        request(app).get('/api/departments/overview'),
      ]);
      for (const res of checks) {
        expect(res.status).toBe(401);
      }
    });

    it('blocks ALUMNI role from staff/CMS/Support/Department/Event admin endpoints', async () => {
      const checks = await Promise.all([
        request(app).put('/api/content/menu-controls').set('Authorization', `Bearer ${alumniAToken}`).send({}),
        request(app).get('/api/support/tickets').set('Authorization', `Bearer ${alumniAToken}`),
        request(app).post('/api/events').set('Authorization', `Bearer ${alumniAToken}`).send({ title: 'X' }),
        request(app).get('/api/departments/overview').set('Authorization', `Bearer ${alumniAToken}`),
      ]);
      for (const res of checks) {
        expect(res.status).toBe(403);
      }
    });

    it('enforces SUPER_ADMIN vs ADMIN separation on governance, permissions, backups, and settings', async () => {
      const checks = await Promise.all([
        request(app).put('/api/admin/roles/permissions').set('Authorization', `Bearer ${adminToken}`).send({}),
        request(app).get('/api/admin/modules/governance').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/admin/backup-security').set('Authorization', `Bearer ${adminToken}`),
        request(app).get('/api/admin/settings').set('Authorization', `Bearer ${adminToken}`),
        request(app).post('/api/admin/users').set('Authorization', `Bearer ${adminToken}`).send({
          email: 'escalated-super@astu.edu.et',
          role: Role.SUPER_ADMIN,
        }),
      ]);
      for (const res of checks) {
        expect(res.status).toBe(403);
      }
    });

    it('blocks SSRF internal IP probing via admin integration tester', async () => {
      const resLocal = await request(app)
        .post('/api/admin/settings/test-integration')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ type: 'registrar', config: { regApiEndpoint: 'http://127.0.0.1:8080/secret' } });
      expect([400, 403]).toContain(resLocal.status);

      const resMeta = await request(app)
        .post('/api/admin/settings/test-integration')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ type: 'registrar', config: { regApiEndpoint: 'http://169.254.169.254/latest/meta-data/' } });
      expect([400, 403]).toContain(resMeta.status);
    });
  });

  describe('3. Business Logic, Mass Assignment & IDOR Protection', () => {
    it('prevents employer mass assignment on verificationStatus/isPremium and omits user.password in talent search', async () => {
      await request(app)
        .put('/api/employer/profile')
        .set('Authorization', `Bearer ${employerToken}`)
        .send({
          companyName: 'SecTest Corp Updated',
          isPremium: true,
          verificationStatus: 'REJECTED',
        });

      const updatedProfile = await prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
      expect(updatedProfile?.isPremium).toBe(false);

      const talentRes = await request(app)
        .get('/api/employer/talent')
        .set('Authorization', `Bearer ${employerToken}`);
      expect(talentRes.status).toBe(200);
      const serialized = JSON.stringify(talentRes.body);
      expect(serialized).not.toContain('hashed_password_placeholder');
      expect(serialized).not.toContain('"password":');
    });

    it('fails closed on unverified Chapa payments (employer premium, alumni document, donations)', async () => {
      const premRes = await request(app)
        .post('/api/employer/verify-premium')
        .set('Authorization', `Bearer ${employerToken}`)
        .send({ tx_ref: 'FAKE-TX-123' });
      expect(premRes.status).toBeGreaterThanOrEqual(400);

      const docPayRes = await request(app)
        .post('/api/alumni/payments/chapa/verify-document')
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ tx_ref: 'FAKE-DOC-TX', documentType: 'Transcript', amount: 250 });
      expect(docPayRes.status).toBeGreaterThanOrEqual(400);

      const donRes = await request(app)
        .post('/api/alumni/donations')
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ amount: 500, paymentRef: 'UNVERIFIED-REF' });
      expect(donRes.status).toBeGreaterThanOrEqual(400);
    });

    it('prevents cross-user IDOR on notifications and chat message deleteForEveryone', async () => {
      const notifRes = await request(app)
        .put(`/api/notifications/${notificationBId}/read`)
        .set('Authorization', `Bearer ${alumniAToken}`);
      expect([403, 404]).toContain(notifRes.status);

      const chatDelRes = await request(app)
        .delete(`/api/chat/message/${chatMessageBId}`)
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ deleteForEveryone: true });
      expect([403, 404]).toContain(chatDelRes.status);

      const chatStillExists = await prisma.chatMessage.findUnique({ where: { id: chatMessageBId } });
      expect(chatStillExists).not.toBeNull();
    });

    it('hides DRAFT jobs in public listing and blocks applying to DRAFT jobs', async () => {
      const listRes = await request(app).get('/api/jobs');
      expect(listRes.status).toBe(200);
      const jobsJson = JSON.stringify(listRes.body);
      expect(jobsJson).not.toContain('Internal Draft Position');

      const applyRes = await request(app)
        .post(`/api/jobs/${draftJobId}/apply`)
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ coverLetter: 'Attempt to apply to draft job' });
      expect([400, 403, 404]).toContain(applyRes.status);
    });

    it('enforces DEPARTMENT_HEAD isolation on analytics queries', async () => {
      const res = await request(app)
        .get('/api/analytics/dashboard?department=SWE_SEC')
        .set('Authorization', `Bearer ${deptHeadToken}`);
      expect([200, 403]).toContain(res.status);
      if (res.status === 200) {
        const appliedDept = res.body?.data?.departmentScope || res.body?.data?.department;
        if (appliedDept) {
          expect(String(appliedDept)).not.toBe('SWE_SEC');
        }
      }
    });
  });

  describe('4. File Upload Validation, Protected /uploads & WebSocket Auth', () => {
    it('rejects HTML/executable upload disguised via MIME/extension in support tickets', async () => {
      const res = await request(app)
        .post('/api/support/tickets')
        .field('category', 'LOGIN_ISSUE')
        .field('fullName', 'Attacker Test')
        .field('contactEmail', 'attacker@example.com')
        .field('message', 'Malicious SVG test')
        .attach('attachments', Buffer.from('<svg onload=alert(1)></svg>'), {
          filename: 'payload.svg',
          contentType: 'image/svg+xml',
        });
      expect(res.status).toBeGreaterThanOrEqual(400);
    });

    it('blocks unauthenticated and unauthorized access to private /uploads directories', async () => {
      const unauthDoc = await request(app).get('/uploads/VerificationDocument/id-scan.pdf');
      expect(unauthDoc.status).toBe(401);

      const alumniSupport = await request(app)
        .get('/uploads/Support/ticket-secret.png')
        .set('Authorization', `Bearer ${alumniAToken}`);
      expect(alumniSupport.status).toBe(403);

      const traversalRes = await request(app)
        .get('/uploads/Support/../../.env')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect([403, 404]).toContain(traversalRes.status);
    });

    it('rejects unauthenticated Socket.IO handshake', async () => {
      const server = http.createServer(app);
      SocketServer.initialize(server);
      const io = SocketServer.getIO();
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      try {
        const openRes = await request(baseUrl).get('/socket.io/?EIO=4&transport=polling');
        expect(openRes.status).toBe(200);
        const jsonStart = openRes.text.indexOf('{');
        const payload = JSON.parse(openRes.text.slice(jsonStart));
        expect(payload.sid).toBeTruthy();

        await request(baseUrl)
          .post(`/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(payload.sid)}`)
          .set('Content-Type', 'text/plain;charset=UTF-8')
          .send('40');

        const pollRes = await request(baseUrl).get(
          `/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(payload.sid)}`
        );
        expect(pollRes.text).toContain('Unauthorized: Authentication token required');
      } finally {
        await new Promise<void>((resolve) => io.close(() => server.close(() => resolve())));
      }
    });
  });

  describe('5. Functional Parity Verification (Security Controls Preserve Normal Flows)', () => {
    it('preserves valid 2FA verify-then-disable flow for authenticated users', async () => {
      const { storeEmail2FAOTP } = require('../../src/core/utils/totp.utils');
      storeEmail2FAOTP('sec-alumni-a@astu.edu.et', '654321');

      const verifyRes = await request(app)
        .post('/api/auth/verify-2fa-code')
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ email: 'sec-alumni-a@astu.edu.et', code: '654321' });
      expect(verifyRes.status).toBe(200);

      // Even though verify-2fa-code consumed the OTP, recent reauth window allows disabling 2FA cleanly
      const disableRes = await request(app)
        .put('/api/auth/toggle-2fa')
        .set('Authorization', `Bearer ${alumniAToken}`)
        .send({ enabled: false, twoFactorCode: '654321' });
      expect(disableRes.status).toBe(200);
    });

    it('preserves valid PNG attachment upload on public support endpoint', async () => {
      // Minimal valid 1x1 PNG binary header + IEND
      const validPng = Buffer.from(
        '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d76360606000000004000127347c080000000049454e44ae426082',
        'hex'
      );
      const res = await request(app)
        .post('/api/support/tickets')
        .field('category', 'LOGIN_ISSUE')
        .field('fullName', 'Valid Alumni')
        .field('contactEmail', 'valid.alumni@astu.edu.et')
        .field('message', 'Legitimate support ticket with real PNG screenshot')
        .attach('attachments', validPng, {
          filename: 'screenshot.png',
          contentType: 'image/png',
        });
      expect([200, 201]).toContain(res.status);
      const uploadedFiles = res.body?.data?.attachments;
      if (Array.isArray(uploadedFiles)) {
        const fs = require('fs');
        const path = require('path');
        for (const f of uploadedFiles) {
          const target = path.join(process.cwd(), 'uploads', 'Support', path.basename(String(f)));
          if (fs.existsSync(target)) {
            try { fs.unlinkSync(target); } catch {}
          }
        }
      }
    });

    it('preserves authenticated public CMS, jobs, and ICT ops operational actions', async () => {
      const [jobsRes, cmsRes, ictOpRes] = await Promise.all([
        request(app).get('/api/jobs'),
        request(app).get('/api/content/menu-controls'),
        request(app)
          .post('/api/admin/technical-ops/action')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ action: 'FLUSH_REDIS_CACHE' }),
      ]);
      expect(jobsRes.status).toBe(200);
      expect(cmsRes.status).toBe(200);
      expect(ictOpRes.status).toBe(200);
    });

    it('allows ALUMNI_OFFICE access to surveys, analytics, and reports while still blocking admin-only user/system routes', async () => {
      const alumniOfficeToken = generateAccessToken({
        userId: 'user-cms-1',
        email: 'alumnioffice@astu.edu.et',
        role: Role.ALUMNI_OFFICE,
      });

      const [surveysRes, analyticsRes, reportsRes, deptsRes] = await Promise.all([
        request(app).get('/api/surveys/templates').set('Authorization', `Bearer ${alumniOfficeToken}`),
        request(app).get('/api/analytics/report').set('Authorization', `Bearer ${alumniOfficeToken}`),
        request(app).get('/api/admin/reports/metrics').set('Authorization', `Bearer ${alumniOfficeToken}`),
        request(app).get('/api/admin/departments').set('Authorization', `Bearer ${alumniOfficeToken}`),
      ]);
      expect(surveysRes.status).toBe(200);
      expect(analyticsRes.status).toBe(200);
      expect(reportsRes.status).toBe(200);
      expect(deptsRes.status).toBe(200);

      const [usersDenied, settingsDenied] = await Promise.all([
        request(app).get('/api/admin/users').set('Authorization', `Bearer ${alumniOfficeToken}`),
        request(app).get('/api/admin/settings').set('Authorization', `Bearer ${alumniOfficeToken}`),
      ]);
      expect(usersDenied.status).toBe(403);
      expect(settingsDenied.status).toBe(403);
    });
  });
});
