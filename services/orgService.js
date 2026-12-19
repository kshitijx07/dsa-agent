import { query as pgQuery, queryRead as pgQueryRead } from '../db/pool.js';

/**
 * B2B Multi-Organization Cohort Service (Scoped RBAC + ABAC for Mentors/Educators).
 * Mentors see ONLY assigned students' anonymized aggregate mastery & recurring bug classes
 * within their own org_id — never emails, billing details, API keys, or other organizations.
 */
export class OrgService {
  constructor(deps = {}) {
    this.dbQuery = deps.dbQuery || pgQuery;
    this.dbReadQuery = deps.dbQuery || pgQueryRead;
  }

  async createOrg({ slug, name, planTier = 'elite', seatLimit = 50, creatorUserId = null }) {
    const cleanSlug = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 64);
    const cleanName = String(name || '').trim().slice(0, 120);
    if (!cleanSlug || cleanName.length < 2) {
      throw Object.assign(new Error('Valid org slug and name are required.'), { statusCode: 400 });
    }
    const res = await this.dbQuery(
      `INSERT INTO organizations (slug, name, plan_tier, seat_limit)
       VALUES ($1, $2, $3, $4)
       RETURNING id, slug, name, plan_tier AS "planTier", seat_limit AS "seatLimit", is_active AS "isActive", created_at AS "createdAt"`,
      [cleanSlug, cleanName, ['free', 'pro', 'elite'].includes(planTier) ? planTier : 'elite', Math.max(1, Math.min(5000, Number(seatLimit) || 50))]
    );
    const org = res.rows[0];
    if (creatorUserId) {
      await this.dbQuery(
        `INSERT INTO org_memberships (org_id, user_id, org_role)
         VALUES ($1, $2, 'owner')
         ON CONFLICT (org_id, user_id) DO NOTHING`,
        [org.id, creatorUserId]
      );
    }
    return org;
  }

  async listOrgsForUser({ userId, role = 'user' }) {
    if (role === 'admin') {
      const res = await this.dbReadQuery(
        `SELECT o.id, o.slug, o.name, o.plan_tier AS "planTier", o.seat_limit AS "seatLimit",
                'admin' AS "orgRole",
                (SELECT COUNT(*)::int FROM org_memberships m WHERE m.org_id = o.id) AS "memberCount"
         FROM organizations o
         WHERE o.is_active = TRUE
         ORDER BY o.created_at DESC`
      );
      return res.rows || [];
    }
    const res = await this.dbReadQuery(
      `SELECT o.id, o.slug, o.name, o.plan_tier AS "planTier", o.seat_limit AS "seatLimit",
              m.org_role AS "orgRole",
              (SELECT COUNT(*)::int FROM org_memberships m2 WHERE m2.org_id = o.id) AS "memberCount"
       FROM organizations o
       JOIN org_memberships m ON m.org_id = o.id
       WHERE m.user_id = $1 AND o.is_active = TRUE
       ORDER BY o.created_at DESC`,
      [userId]
    );
    return res.rows || [];
  }

  async addMember({ orgId, userId, orgRole = 'student' }) {
    const cleanRole = ['owner', 'mentor', 'student'].includes(orgRole) ? orgRole : 'student';
    const res = await this.dbQuery(
      `INSERT INTO org_memberships (org_id, user_id, org_role)
       VALUES ($1, $2, $3)
       ON CONFLICT (org_id, user_id) DO UPDATE SET org_role = EXCLUDED.org_role
       RETURNING org_id AS "orgId", user_id AS "userId", org_role AS "orgRole"`,
      [orgId, userId, cleanRole]
    );
    return res.rows[0];
  }

  async getAnonymizedCohortSummary({ orgId, actorUserId, actorRole = 'user' }) {
    if (actorRole !== 'admin') {
      const mem = await this.dbReadQuery(
        `SELECT org_role FROM org_memberships WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
        [orgId, actorUserId]
      );
      const roleInOrg = mem.rows[0]?.org_role;
      if (!roleInOrg || !['owner', 'mentor'].includes(roleInOrg)) {
        throw Object.assign(new Error('Forbidden: mentor/owner access within this organization is required.'), { statusCode: 403 });
      }
    }

    const [statsRes, topicRes] = await Promise.all([
      this.dbReadQuery(
        `SELECT COUNT(*)::int AS "studentCount",
                COALESCE(ROUND(AVG(u.xp_total)), 0)::int AS "avgXp",
                COALESCE(ROUND(AVG(u.streak_days), 1), 0)::float AS "avgStreakDays"
         FROM org_memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.org_id = $1 AND m.org_role = 'student' AND u.is_active = TRUE`,
        [orgId]
      ),
      this.dbReadQuery(
        `SELECT l.topic,
                COUNT(*)::int AS learners,
                COALESCE(ROUND(AVG(l.accuracy)::numeric, 2), 0)::float AS "avgAccuracy"
         FROM org_memberships m
         JOIN learner_topic_memory l ON l.user_id = m.user_id::text
         WHERE m.org_id = $1 AND m.org_role = 'student'
         GROUP BY l.topic
         ORDER BY "avgAccuracy" ASC, learners DESC
         LIMIT 10`,
        [orgId]
      ),
    ]);

    return {
      orgId,
      anonymized: true,
      students: statsRes.rows[0] || { studentCount: 0, avgXp: 0, avgStreakDays: 0 },
      weakestTopics: topicRes.rows || [],
    };
  }
}

export const orgService = new OrgService();
