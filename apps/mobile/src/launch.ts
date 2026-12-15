// Whether the app was opened by a person. An iPhone relaunches the whole app in the
// background when it crosses a watched jobsite's edge (arrival-task.ts); the task works with
// no screen, and nothing else may start then: mounting the screens would load the sign-in
// service and ask for a sync at the moment of arrival, which the clock by notification
// promises leaves the phone only on a tap. Anything but "background" has a person there,
// or soon will: the phone has not said yet, or the app is on its way forward.
export const startsInFront = (state: string | null | undefined): boolean =>
  state !== "background";
