export const blankBeforeAssertion = {
  meta: {
    type: "layout",
    docs: {
      description:
        "require a blank line before the first assertion in each test block",
    },
    fixable: "whitespace",
    schema: [],
  },

  create(context) {
    function isAssertionCall(node) {
      if (node.type === "CallExpression") {
        const callee = node.callee;
        if (callee.type === "Identifier") {
          const isExpectCall = callee.name === "expect";
          return isExpectCall;
        }

        if (callee.type === "MemberExpression") {
          if (
            callee.object.type === "Identifier" &&
            callee.object.name === "assert"
          ) {
            return true;
          }

          const isChainedAssertion = isAssertionCall(callee.object);
          return isChainedAssertion;
        }
      }

      if (node.type === "MemberExpression") {
        const isMemberAssertion = isAssertionCall(node.object);
        return isMemberAssertion;
      }

      return false;
    }

    function isPreviousSiblingAssertion(node) {
      const siblings = node.parent?.body;
      if (!siblings) {
        return false;
      }

      const index = siblings.indexOf(node);
      if (index <= 0) {
        return false;
      }

      const previous = siblings[index - 1];
      const isPreviousAssertion =
        previous.type === "ExpressionStatement" &&
        isAssertionCall(previous.expression);

      return isPreviousAssertion;
    }

    function hasBlankLineBefore(node) {
      const tokenBefore = context.sourceCode.getTokenBefore(node);
      if (!tokenBefore) {
        return true;
      }

      if (tokenBefore.value === "{") {
        return true;
      }

      const textBetween = context.sourceCode.text.slice(
        tokenBefore.range[1],
        node.range[0],
      );

      const hasBlankLine = textBetween.includes("\n\n");
      return hasBlankLine;
    }

    const visitors = {
      ExpressionStatement(node) {
        if (!isAssertionCall(node.expression)) {
          return;
        }

        if (isPreviousSiblingAssertion(node)) {
          return;
        }

        if (hasBlankLineBefore(node)) {
          return;
        }

        context.report({
          node,
          message: "Expected a blank line before the first assertion.",
          fix(fixer) {
            const tokenBefore = context.sourceCode.getTokenBefore(node);
            const blankLineFix = fixer.insertTextAfter(tokenBefore, "\n");
            return blankLineFix;
          },
        });
      },
    };

    return visitors;
  },
};
