import nodemailer from 'nodemailer';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';

let cachedTransporter = null;

function getEmailTransporter() {
  if (!env.smtp.host || !env.smtp.user || !env.smtp.pass) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

export async function sendEmailSafely({ to, subject, text, html }) {
  const transporter = getEmailTransporter();
  if (!transporter) {
    if (env.nodeEnv !== 'test') {
      console.log(`[mail-dev-fallback] To: ${to} | Subject: ${subject}`);
    }
    return { sent: false, mode: 'dev-fallback' };
  }

  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject,
      text,
      html,
    });
    return { sent: true, mode: 'smtp' };
  } catch (error) {
    console.error('[mail] Failed to send email:', error?.message || error);
    return { sent: false, mode: 'error', error: error?.message };
  }
}

export async function createNotification({
  userId,
  title,
  message,
  type = 'SYSTEM',
  relatedEntityType = null,
  relatedEntityId = null,
  sendEmail = false,
}) {
  if (!userId) return null;

  let emailSent = false;
  if (sendEmail) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });
    if (user?.email) {
      const mailResult = await sendEmailSafely({
        to: user.email,
        subject: `[DataStraw Workforce] ${title}`,
        text: `Hello ${user.fullName},\n\n${message}\n\n— DataStraw Workforce`,
      });
      emailSent = mailResult.sent;
    }
  }

  return prisma.notification.create({
    data: {
      userId,
      title,
      message,
      type,
      relatedEntityType,
      relatedEntityId: relatedEntityId ? String(relatedEntityId) : null,
      emailSent,
    },
  });
}

export async function notifyRoles({
  roles = ['OPERATIONS_MANAGER', 'SUPER_ADMIN'],
  podId = null,
  title,
  message,
  type = 'SYSTEM',
  relatedEntityType = null,
  relatedEntityId = null,
  sendEmail = false,
}) {
  const users = await prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      role: { in: roles },
      ...(podId
        ? {
            OR: [
              { role: { in: ['SUPER_ADMIN', 'OPERATIONS_MANAGER'] } },
              { employee: { podId } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  if (users.length === 0) return [];

  return Promise.all(
    users.map((u) =>
      createNotification({
        userId: u.id,
        title,
        message,
        type,
        relatedEntityType,
        relatedEntityId,
        sendEmail,
      })
    )
  );
}
