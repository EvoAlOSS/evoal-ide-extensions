grammar EvoalBaseLanguage
import 'Terminals'
import 'model-types'

entry ExpressionRule returns Expression:
    OrExpressionRule 
;

OrExpressionRule returns OrExpression:
    subExpressions+=XorExpressionRule  ("OR" subExpressions+=XorExpressionRule  )*  
;

XorExpressionRule returns XorExpression:
    subExpressions+=AndExpressionRule  ("XOR" subExpressions+=AndExpressionRule  )*  
;

AndExpressionRule returns AndExpression:
    subExpressions+=NotExpressionRule  ("AND" subExpressions+=NotExpressionRule  )*  
;

NotExpressionRule returns NotExpression:
    (negated?="!" )? operand=ComparisonExpressionRule   
;

ComparisonExpressionRule returns ComparisonExpression:
    leftOperand=AddOrSubtractExpressionRule  (comparison+=PartialComparisonExpressionRule )*  
;

PartialComparisonExpressionRule returns PartialComparisonExpression:
    operator=ComparisonOperator  subExpression=AddOrSubtractExpressionRule   
;

ComparisonOperator returns ComparisonOperator:
    ComparisonOperator_GreaterThan | ComparisonOperator_GreaterEqual | 
    ComparisonOperator_Equal | ComparisonOperator_Unequal | ComparisonOperator_LessEqual | 
    ComparisonOperator_LessThan
;

ComparisonOperator_GreaterThan returns string: '>' ;
ComparisonOperator_GreaterEqual returns string: ">=" ;
ComparisonOperator_Equal returns string: "=" ;
ComparisonOperator_Unequal returns string: "!=" ;
ComparisonOperator_LessEqual returns string: "<=" ;
ComparisonOperator_LessThan returns string: "<" ;

AddOrSubtractExpressionRule returns AddOrSubtractExpression:
    leftOperand=MultiplyDivideModuloExpressionRule  (operators+=AddOrSubtractOperator  operands+=MultiplyDivideModuloExpressionRule  )*  
;

AddOrSubtractOperator returns AddOrSubtractOperator:
    AddOrSubtractOperator_Add | AddOrSubtractOperator_Subtract
;
AddOrSubtractOperator_Add returns string: '+' ;
AddOrSubtractOperator_Subtract returns string: '-' ;

MultiplyDivideModuloExpressionRule returns MultiplyDivideModuloExpression:
    leftOperand=PowerOfExpressionRule  (operators+=MultiplyDivideModuloOperator  operands+=PowerOfExpressionRule  )*  
;

MultiplyDivideModuloOperator returns MultiplyDivideModuloOperator:
    MultiplyDivideModuloOperator_Multiply | MultiplyDivideModuloOperator_Divide | MultiplyDivideModuloOperator_Modulo
;
MultiplyDivideModuloOperator_Multiply returns MultiplyDivideModuloOperator_Multiply: '*' ;
MultiplyDivideModuloOperator_Divide returns MultiplyDivideModuloOperator_Divide: "/" ;
MultiplyDivideModuloOperator_Modulo returns MultiplyDivideModuloOperator_Modulo: '%' ;

PowerOfExpressionRule returns PowerOfExpression:
    leftOperand=UnaryAddOrSubtractExpressionRule  ('^' rightOperand=PowerOfExpressionRule  )?  
;

UnaryAddOrSubtractExpressionRule returns UnaryAddOrSubtractExpression:
    (operators+=AddOrSubtractOperator )* subExpression=ValueRule   
;

ValueRule returns Value:
    ArrayRule | CallRule | BaseLiteralRule | ParanthesesRule | ReferenceRule 
;

ArrayRule returns List:
    {List} '[' (values+=ValueRule  (',' values+=ValueRule  )* )? ']'  
;

ParanthesesRule returns Parantheses:
    '(' subExpression=ExpressionRule  ')'  
;

CallRule returns Call:
    function=FunctionNameRule  '(' (parameters+=ExpressionRule  (',' parameters+=ExpressionRule  )* )? ')'  
;

ReferenceRule returns ValueReference:
    ConstantReferenceRule | DataReferenceRule | SelfReferenceRule
;

DataReferenceRule returns DataReference:
    'data' definition=[DataDescription:QualifiedName ]  
;

SelfReferenceRule returns SelfReference:
    {SelfReference} 'value'  
;

ConstantReferenceRule returns ConstantReference:
    definition=[ConstantDefinition:QualifiedName ] 
;

BaseLiteralRule returns Literal:
    NumberLiteralRule | StringLiteralRule | BooleanLiteralRule | InstanceLiteralRule 
;

InstanceLiteralRule returns Instance:
    definition=[TypeDefinition:QualifiedName ] '{' attributes+=AttributeRule * '}'  
;

AttributeRule returns Attribute:
    definition=[AttributeDefinition:StringOrId ] ':=' value=ExpressionRule  ';'  
;

NumberLiteralRule returns NumberLiteral:
    RealLiteralRule | IntegerLiteralRule 
;

RealLiteralRule returns RealLiteral:
    literal=DOUBLE  (factor=Factor )?  
;

IntegerLiteralRule returns IntegerLiteral:
    literal=INT (factor=Factor )?  
;

StringLiteralRule returns StringLiteral:
    value=STRING  
;

Factor returns Factor:
    Factor_Yotta | Factor_Zetta | Factor_Exa | Factor_Peta | Factor_Tera | 
    Factor_Giga | Factor_Mega | Factor_Kilo | Factor_Hecto | Factor_Deka | 
    Factor_Deci | Factor_Centi | Factor_Milli | Factor_Micro | Factor_Nano | 
    Factor_Piko | Factor_Femto | Factor_Atto | Factor_Zepto | Factor_Yocto
;
Factor_Yotta returns Factor_Yotta: 'Y' ;
Factor_Zetta returns string: 'Z' ;
Factor_Exa returns string: 'E' ;
Factor_Peta returns string: 'P' ;
Factor_Tera returns string: 'T' ;
Factor_Giga returns string: 'G' ;
Factor_Mega returns string: 'M' ;
Factor_Kilo returns string: 'k' ;
Factor_Hecto returns string: 'h' ;
Factor_Deka returns string: 'da' ;
Factor_Deci returns string: 'd' ;
Factor_Centi returns string: 'c' ;
Factor_Milli returns string: 'm' ;
Factor_Micro returns string: 'µ' ;
Factor_Nano returns string: 'n' ;
Factor_Piko returns string: 'p' ;
Factor_Femto returns string: 'f' ;
Factor_Atto returns string: 'a' ;
Factor_Zepto returns string: 'z' ;
Factor_Yocto returns string: 'y' ;

BooleanLiteralRule returns BooleanLiteral:
    {BooleanLiteral} (value?='true'  | 'false' ) 
;

TypeDefinitionRule returns TypeDefinition:
    (constraints+=ConstraintRule )* (abstract?='abstract' )? 'type' name=StringOrId  ('extends' superType=[TypeDefinition:QualifiedName ] )? '{' attributes+=AttributeDefinitionRule * '}'  
;

ConstraintRule returns Instance:
    '@' InstanceLiteralRule  
;

AttributeDefinitionRule returns AttributeDefinition:
    (constraints+=ConstraintRule )* name=StringOrId  ':' ^type=TypeRule  (':=' initialisation=ExpressionRule  )? ';'  
;

TypeRule returns Type:
    StringTypeRule | IntTypeRule | RealTypeRule | BooleanTypeRule | LiteralTypeRule | ArrayTypeRule | InstanceTypeRule | VoidTypeRule | ExpressionTypeRule | DataTypeRule 
;

LiteralTypeRule returns LiteralType:
    {LiteralType} 'literal'  
;

InstanceTypeRule returns InstanceType:
    {InstanceType} 'instance' definition=[TypeDefinition:QualifiedName ]  
;

StringTypeRule returns StringType:
    {StringType} 'string'  
;

ExpressionTypeRule returns ExpressionType:
    {ExpressionType} 'expression'  
;

IntTypeRule returns IntType:
    {IntType} 'int'  
;

RealTypeRule returns RealType:
    {RealType} 'real'  
;

BooleanTypeRule returns BooleanType:
    {BooleanType} 'boolean'  
;

VoidTypeRule returns VoidType:
    {VoidType} 'void'  
;

DataTypeRule returns DataType:
    {DataType} 'data'  
;

ArrayTypeRule returns ArrayType:
    'array' elements=TypeRule   
;

FunctionDefinitionRule returns FunctionDefinition:
    'def' ^type=TypeRule  name=StringOrId  '(' (parameters+=ParameterRule  (',' parameters+=ParameterRule  )* )? ')' ';'  
;

ConstantDefinitionRule returns ConstantDefinition:
    'const' ^type=TypeRule  name=StringOrId  ':=' value=ExpressionRule  ';'  
;

ParameterRule returns Parameter:
    ^type=TypeRule  name=StringOrId   
;

ImportRule returns Import:
    'import' language=STRING  'from' importedNamespace=QualifiedName  ";"  
;

FunctionNameRule returns DefinedFunctionName:
    definition=[FunctionDefinition:QualifiedName ] 
;

QualifiedName returns string:
    StringOrId ('.' StringOrId )*  
;

StringOrId returns string:
    QUOTED_ID | ID 
;