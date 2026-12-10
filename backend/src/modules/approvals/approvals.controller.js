import * as service from './approvals.service.js';

export async function decide(req, res) {
  const result = await service.decideClaim(req.user, req.valid.params.id, req.valid.body);
  res.json({ data: { claim: result } });
}

export async function queue(req, res) {
  res.json({ data: await service.approvalQueue(req.user, req.valid.query) });
}
