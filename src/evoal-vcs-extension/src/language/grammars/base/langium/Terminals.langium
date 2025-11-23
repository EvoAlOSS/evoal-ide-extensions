terminal ID returns string:'^'? ('a' ..'z' | 'A' ..'Z' | '_' )('a' ..'z' | 'A' ..'Z' | '_' | '0' ..'9' )* ;
terminal DOUBLE returns number:
    /-?\d+\.\d*([eE][+-]?\d+)?/
  | /-?\d+([eE][+-]?\d+)/ ;
terminal DIGIT returns string:/[0-9]/ ;
terminal EXPONENT returns string:'e' ('+' | '-' )?/[0-9]/+  ;
terminal INT returns number:'-'? /[0-9]/+  ;
terminal QUOTED_ID returns string:"'" ('\\' . |  !('\\' | "'" ))*"'"  ;
terminal STRING returns string:'"' ('\\' . |  !('\\' | '"' ))*'"'  ;
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;
hidden terminal WS returns string:(' ' | '\t' | '\r' | '\n' )+;
terminal ANY_OTHER returns string:.;
