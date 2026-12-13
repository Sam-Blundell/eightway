// Serves the client (static assets) and, from checkpoint 6, routes /ws/<cell> to Durable Objects.
export default {
  async fetch(): Promise<Response> {
    return new Response("Not found", { status: 404 });
  },
};
