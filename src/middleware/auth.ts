import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRole = 'super_admin' | 'sports_coordinator' | 'coach' | 'referee' | 'viewer';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  houseId: number | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

const INITIAL_ADMIN_EMAIL = (process.env.INITIAL_ADMIN_EMAIL || 'shivenrawal20@gmail.com').toLowerCase();

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'User';

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    if (row.email !== email || row.displayName !== displayName) {
      const updated = await db
        .update(users)
        .set({ email, displayName, updatedAt: new Date() })
        .where(eq(users.id, row.id))
        .returning();
      return updated[0] as DbUser;
    }
    return row as DbUser;
  }

  // Check if any super_admin exists yet; first user or designated owner becomes super_admin
  const existingAdmins = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'super_admin'))
    .limit(1);

  const shouldBeSuperAdmin = existingAdmins.length === 0 || email === INITIAL_ADMIN_EMAIL;
  const assignedRole: UserRole = shouldBeSuperAdmin ? 'super_admin' : 'viewer';

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName,
      role: assignedRole,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        displayName,
        updatedAt: new Date(),
      },
    })
    .returning();

  return inserted[0] as DbUser;
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
  } catch {
    // Proceed as unauthenticated viewer if token is invalid on public read route
  }
  next();
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUser(decoded);
    if (!dbUser.isActive) {
      return res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
    }
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRoles = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    next();
  };
};
