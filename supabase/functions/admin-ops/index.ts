import { handleAdminOps } from './handler.ts'

declare const Deno: {
  env: { get: (name: string) => string | undefined }
  serve: (handler: (req: Request) => Response | Promise<Response>) => void
}

Deno.serve((req: Request) => handleAdminOps(req, (name) => Deno.env.get(name)))
