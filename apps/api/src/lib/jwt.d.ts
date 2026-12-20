import '@fastify/jwt';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      role: 'reviewer' | 'senior_reviewer' | 'admin';
    };
    user: {
      sub: string;
      role: 'reviewer' | 'senior_reviewer' | 'admin';
    };
  }
}
