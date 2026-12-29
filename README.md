This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Supabase and local account setup

1. Copy `.env.example` to `.env.local`.
2. Create a free Supabase project.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Set `SUPABASE_SERVICE_ROLE_KEY` only on the server for account deletion and admin operations.
5. Set `NEXT_PUBLIC_SITE_URL` to the local or deployed site origin.
6. Apply all Supabase migrations in timestamp order from `supabase/migrations/` through `202612280003_serialize_account_deletion_recovery.sql` in a disposable database or approved migration process before production.
7. In Supabase Auth URL Configuration, allow the local callback and production callback URL:
   - Local: `http://localhost:3000/auth/callback`
   - Production: `https://your-domain/auth/callback`
8. Assign an initial admin by inserting the matching admin role into `user_roles` for a trusted auth user. Never allow a browser client to assign admin roles.

PDF files continue to be processed in the browser and are not uploaded or stored by the account database.
