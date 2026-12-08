export const validate = (shapes) => (req, res, next) => {
  try {
    req.valid = {
      body: shapes.body ? shapes.body.parse(req.body) : undefined,
      query: shapes.query ? shapes.query.parse(req.query) : undefined,
      params: shapes.params ? shapes.params.parse(req.params) : undefined,
    };
    next();
  } catch (err) {
    next(err);
  }
};
