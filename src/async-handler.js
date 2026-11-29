'use strict';

module.exports = function asyncHandler(fn) {
  return function tratar(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
