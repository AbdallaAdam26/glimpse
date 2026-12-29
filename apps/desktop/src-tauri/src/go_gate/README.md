# Go dispatch cancellation

Only `Consent` owns a strong reference to the current grant generation. Each lease holds a weak reference. Revoking, replacing or dropping the grant invalidates outstanding leases even if the same scope is granted again. Keep this single-owner invariant when changing consent storage.

Dispatch checks the original lease and the request cancellation flag before calling the sender and after it returns. The HTTP guard checks both again after preparation immediately before execution, on return and while reading. The desktop releases its state locks before transport and revalidates the workspace, selection and policy before releasing a reply.

These checks cannot make revocation atomic with sending bytes. Cancellation after the final check cannot recall a request or interrupt a blocking operation. An injected sender sees the request flag only and must never substitute for the guarded HTTP path in production. No live client or renderer route is enabled.
