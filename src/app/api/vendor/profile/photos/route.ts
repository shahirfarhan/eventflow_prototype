import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

const MIN_PHOTOS = 3
const MAX_PHOTOS = 8

// Uploaded images come back from /api/upload as full links (or site paths)
const imageUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v) || v.startsWith("/"), "Invalid image link")

const schema = z.object({
  photos: z
    .array(imageUrl)
    .max(MAX_PHOTOS, `You can add up to ${MAX_PHOTOS} photos`),
})

/**
 * PUT /api/vendor/profile/photos — save just the vendor's photos
 * (used by the "add 3 photos" popup on the dashboard).
 * First photo = main photo (imageUrl), the rest = galleryImages.
 */
export async function PUT(req: Request) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId || session.user.role !== "VENDOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid photos" },
      { status: 400 }
    )
  }

  const photos = Array.from(new Set(parsed.data.photos))
  if (photos.length < MIN_PHOTOS) {
    return NextResponse.json(
      { error: `Please add at least ${MIN_PHOTOS} photos (you have ${photos.length}).` },
      { status: 400 }
    )
  }

  const profile = await prisma.vendorProfile.findUnique({
    where: { userId },
    select: { id: true },
  })
  if (!profile) {
    return NextResponse.json(
      { error: "Please complete your profile first.", code: "NO_PROFILE" },
      { status: 404 }
    )
  }

  await prisma.vendorProfile.update({
    where: { userId },
    data: {
      imageUrl: photos[0],
      galleryImages: photos.slice(1),
    },
  })

  revalidatePath(`/vendors/${profile.id}`)
  revalidatePath("/vendors")
  revalidatePath("/dashboard", "layout")

  return NextResponse.json({ ok: true, count: photos.length })
}
