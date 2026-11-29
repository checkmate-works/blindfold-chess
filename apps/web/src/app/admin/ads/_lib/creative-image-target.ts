/**
 * The two images an ad creative can carry: the small avatar and the
 * thumbnail override. Shared by the upload route (which validates the
 * request's `target` against it) and the client hook that sends it; a route
 * file cannot export it, and the hook is a client module, so it lives here.
 */
export type CreativeImageTarget = 'avatar' | 'thumbnail';
