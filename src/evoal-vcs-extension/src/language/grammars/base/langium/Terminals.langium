/**
 * Simple identifiers
 */
terminal ID returns string:
  /\^?[a-zA-Z_][a-zA-Z_0-9]*/
;

/**
 * A floating point rule
 */
terminal DOUBLE returns number:
    /-?\d+\.\d*([eE][+-]?\d+)?/
  | /-?\d+([eE][+-]?\d+)/ ;

//terminal DIGIT returns string:
//  /[0-9]/ ;

//terminal EXPONENT returns string:
//  'e' ('+' | '-' )?/[0-9]/+  ;

/**
 * An integer rule
 */
terminal INT returns number:
  '-'? /[0-9]/+  ;

/**
 * A quoted identifier.
 */
terminal QUOTED_ID returns string:
  "'" ('\\' . |  !('\\' | "'" ))*"'"
;

/**
 * String definition
 */
terminal STRING returns string:
  '"' ('\\' . |  !('\\' | '"' ))*'"'
;

/**
 * Multiline comment.
 */
hidden terminal ML_COMMENT:
  /\/\*[\s\S]*?\*\//
;

/**
 * Single line comment
 */
hidden terminal SL_COMMENT:
  /\/\/[^\n\r]*/
;

/**
 * Whitespace rule.
 */
hidden terminal WS returns string:
  /\s+/
;

terminal ANY_OTHER returns string:
  .
;