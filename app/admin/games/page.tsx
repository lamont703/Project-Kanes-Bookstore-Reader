import type { Metadata } from "next"

import { AdminGamesContent } from "@/components/admin/admin-games-content"

export const metadata: Metadata = {
    title: "Games | Kane's Komets Admin",
}

/**
 * Admins only: "/admin/games" is not in EMPLOYEE_ADMIN_PREFIXES (lib/roles.ts),
 * and the tables' row security checks is_admin() as well.
 */
export default function AdminGamesPage() {
    return (
        <div className="min-h-screen p-4 md:p-8">
            <AdminGamesContent />
        </div>
    )
}
