import * as service from './claims.service.js';

export async function create(req, res) {
  const { amount, ...rest } = req.valid.body;
  const claim = await service.createClaim(req.user, { ...rest, amountCents: amount });
  res.status(201).json({ data: { claim } });
}

export async function submit(req, res) {
  res.json({ data: { claim: await service.submitDraft(req.user, req.valid.params.id) } });
}

export async function list(req, res) {
  res.json({ data: await service.listClaims(req.user, req.valid.query) });
}

export async function detail(req, res) {
  res.json({ data: { claim: await service.getClaim(req.user, req.valid.params.id) } });
}

export async function rules(req, res) {
  res.json({ data: { rules: await service.policyRules() } });
}
